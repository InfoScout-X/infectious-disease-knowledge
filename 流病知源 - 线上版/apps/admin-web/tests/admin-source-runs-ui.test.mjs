import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const viewPath = path.join(srcDir, 'views', 'SourceRunsView.vue');
const routerPath = path.join(srcDir, 'router', 'index.ts');
const clientPath = path.join(srcDir, 'admin', 'sourceClient.ts');
const apiPath = path.join(srcDir, 'admin', 'apiClient.ts');

const read = (p) => readFileSync(p, 'utf8');
const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;

const view = read(viewPath);
const routerSource = read(routerPath);
const clientSource = read(clientPath);
const apiSource = read(apiPath);

// Comments are stripped so commented-out code cannot satisfy static assertions.
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const stripComments = (s) => s.replace(STRING_OR_COMMENT, (m, str) => str ?? ' ');

const template = view.slice(0, view.indexOf('<script'));
const helperRuntime = strip(
  view.match(/<script lang="ts">([\s\S]*?)<\/script>/)[1],
  viewPath,
);
const setupSource = view.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
const setupRuntime = strip(setupSource, viewPath);
const routerCode = stripComments(routerSource);
const viewCode = stripComments(view);

const helpers = await import(dataUrl(helperRuntime));

const RUN = {
  runId: '0193f6b0-1111-7222-8333-444455556666',
  sourceCode: 'NHC_DEMO',
  status: 'RUNNING',
};
const SUCCESS_RUN = { ...RUN, status: 'SUCCESS' };
const KEY = 'abcdefghijklmnop';

// ---- Route registration ----------------------------------------------------

test('路由注册：/sources/runs 命名 admin-source-runs，保留现有六条路由与 catch-all', () => {
  assert.match(routerCode, /import\s+SourceRunsView\s+from\s+['"]\.\.\/views\/SourceRunsView\.vue['"]/, 'router imports SourceRunsView');
  assert.match(
    routerCode,
    /\bpath\s*:\s*['"]\/sources\/runs['"]/,
    'router registers /sources/runs',
  );
  assert.match(routerCode, /\bname\s*:\s*['"]admin-source-runs['"]/, 'route is named admin-source-runs');
  assert.match(routerCode, /\bcomponent\s*:\s*SourceRunsView\b/, 'route component is SourceRunsView');

  const routesStart = routerCode.indexOf('const routes');
  const routesBlock = routerCode.slice(routesStart, routerCode.indexOf('createRouter', routesStart));
  const paths = [...routesBlock.matchAll(/\bpath\s*:\s*(['"])(.*?)\1/g)].map((m) => m[2]);
  const names = [...routesBlock.matchAll(/\bname\s*:\s*(['"])(.*?)\1/g)].map((m) => m[2]);
  assert.equal(new Set(paths).size, paths.length, 'route paths are unique');
  assert.equal(new Set(names).size, names.length, 'route names are unique');
  for (const expected of ['/', '/dynamics/review', '/knowledge', '/knowledge/:articleId/versions/:version', '/sources/runs', '/login', '/:pathMatch(.*)*']) {
    assert.ok(paths.includes(expected), `route ${expected} is preserved`);
  }
  assert.equal(paths.filter((p) => p === '/sources/runs').length, 1, '唯一 /sources/runs 路径');
  assert.equal(names.filter((n) => n === 'admin-source-runs').length, 1, '唯一 admin-source-runs 名称');
  assert.match(routesBlock, /path\s*:\s*['"]\/:pathMatch\(\.\*\)\*['"][\s\S]*redirect\s*:\s*['"]\/['"]/, 'catch-all redirect preserved');
});

// ---- Static UI structure ---------------------------------------------------

test('第一横区：常显来源 ID、幂等键输入与触发按钮，使用 WeUI 类与 aria-label', () => {
  const primary = template.slice(template.indexOf('sr-primary'), template.indexOf('sr-secondary'));
  for (const cls of ['weui-cells', 'weui-cells_form', 'weui-cell', 'weui-input', 'weui-btn', 'weui-label']) {
    assert.ok(primary.includes(cls), `第一横区必须使用 WeUI 类 ${cls}`);
  }
  assert.match(primary, /v-model="sourceId"/, '来源 ID 输入绑定 sourceId');
  assert.match(primary, /name="sourceId"/, '来源 ID 字段名');
  assert.match(primary, /maxlength="64"/, '来源 ID 输入 maxlength=64');
  assert.match(primary, /aria-label="采集来源 ID"/, '来源 ID 无障碍名称');
  assert.match(primary, /v-model="idempotencyKey"/, '幂等键输入绑定 idempotencyKey');
  assert.match(primary, /name="idempotencyKey"/, '幂等键字段名');
  assert.match(primary, /aria-label="幂等键"/, '幂等键无障碍名称');
  assert.match(primary, /@submit\.prevent="requestTrigger\(\$event\)"/, '提交走 requestTrigger');
  assert.match(primary, /aria-label="触发采集"/, '触发按钮无障碍名称');
  assert.match(primary, /:disabled="submitting"/, '提交中禁用');
  assert.match(primary, /v-if="triggerError"[\s\S]{0,80}role="alert"/, '触发错误条 role=alert');
});

test('第二横区：核验重点与 ADMIN 权限说明仅提示，不预判授权', () => {
  const secondary = template.slice(template.indexOf('sr-secondary'), template.indexOf('sr-records'));
  assert.match(secondary, /核验重点：/, '显示核验重点');
  assert.match(secondary, /ADMIN/, '显示 ADMIN 权限说明');
  assert.match(secondary, /后端鉴权/, '说明角色由后端鉴权');
  assert.match(secondary, /仅作说明|仅提示/, '前端仅提示不放宽范围');
  assert.doesNotMatch(secondary, /checkbox|v-model=/, '权限说明区不得包含授权控件');
});

test('高风险二次确认面板：dialog/alertdialog、影响范围、勾选框不预勾、Esc 与焦点归还', () => {
  const panelStart = template.indexOf('sr-panel-backdrop');
  const panel = template.slice(panelStart);
  assert.match(panel, /role="dialog"[\s\S]{0,200}aria-modal="true"/, '二次确认面板为模态 dialog');
  assert.match(panel, /role="alertdialog"/, '二次确认区域 alertdialog');
  assert.match(panel, /影响范围：/, '显示影响范围');
  assert.match(panel, /二次确认：/, '显示二次确认提示');
  assert.match(panel, /type="checkbox"/, '确认勾选框存在');
  assert.match(panel, /:checked="false"/, '勾选框不预勾');
  assert.match(panel, /:disabled="!confirmChecked \|\| submitting"/, '未勾选禁止确认');
  assert.match(panel, /@keydown\.esc="closePanel\(\)"/, 'Esc 关闭');
  const bindings = [...panel.matchAll(/@(?:[\w.]+)="(closePanel[^"]*)"/g)].map((m) => m[1]);
  assert.ok(bindings.length >= 2, 'closePanel 绑定存在');
  for (const binding of bindings) {
    assert.equal(binding, 'closePanel()', '模板显式调用 closePanel() 不转发事件');
  }
  assert.match(setupSource, /confirmChecked\.value\s*=\s*false/, '打开/关闭时重置不预勾');
  assert.match(setupSource, /event\.key === 'Escape'/, '全局 Esc 钩子');
  assert.match(setupSource, /lastFocused\.value[\s\S]{0,160}focus\(\)/, '关闭归还焦点到触发按钮');
});

test('本轮触发记录：仅展示 runId/sourceCode/status，内存态不落本地存储', () => {
  const records = template.slice(template.indexOf('sr-records'), template.indexOf('sr-panel-backdrop'));
  assert.match(records, /record\.runId/, '显示 runId');
  assert.match(records, /record\.sourceCode/, '显示 sourceCode');
  assert.match(records, /record\.status/, '显示 status');
  assert.match(records, /runStatusLabel\(record\.status\)/, '使用步骤 2 状态标签纯函数');
  assert.match(records, /v-for="record in records"/, '按本轮记录渲染');
  assert.match(setupSource, /ref<SourceRunResponse\[\]>\(\[\]\)/, '记录为内存 ref 初始为空');
  assert.doesNotMatch(viewCode, /localStorage|indexedDB|sessionStorage/, '不缓存健康数据到本地存储');
  assert.doesNotMatch(records, /health|健康/, '触发记录不展示健康数据');
});

// ---- Static discipline -----------------------------------------------------

test('静态纪律：仅调用步骤 2 triggerSourceRun/路径与状态纯函数，不直接 import apiClient', () => {
  assert.match(
    setupSource,
    /import\s*\{[^}]*\btriggerSourceRun\b[^}]*\}\s*from\s*['"]\.\.\/admin\/sourceClient['"]/,
    '导入步骤 2 triggerSourceRun',
  );
  assert.match(
    setupSource,
    /import\s*\{[^}]*\bsourceRunPath\b[^}]*\}\s*from\s*['"]\.\.\/admin\/sourceClient['"]/,
    '导入步骤 2 sourceRunPath',
  );
  assert.match(
    setupSource,
    /import\s*\{[^}]*\bnormalizeIdempotencyKey\b[^}]*\}\s*from\s*['"]\.\.\/admin\/sourceClient['"]/,
    '导入步骤 2 normalizeIdempotencyKey',
  );
  assert.match(
    setupSource,
    /import\s*\{[^}]*\brunStatusLabel\b[^}]*\}\s*from\s*['"]\.\.\/admin\/sourceClient['"]/,
    '导入步骤 2 runStatusLabel',
  );
  assert.match(setupSource, /triggerSourceRun\(pendingSourceId\.value, pendingKey\.value\)/, '调用步骤 2 triggerSourceRun');
  assert.match(setupSource, /sourceRunPath\(id\)/, '提交前用步骤 2 路径函数校验来源 ID');
  assert.match(setupSource, /normalizeIdempotencyKey\(idempotencyKey\.value\)/, '提交前用步骤 2 校验幂等键');
  assert.doesNotMatch(view, /export function triggerSourceRun|export function sourceRunPath/, '不得重实现步骤 2 包装器');
  assert.doesNotMatch(viewCode, /from\s+['"][^'"]*apiClient['"]/, '不直接 import apiClient');
  assert.doesNotMatch(viewCode, /\badminFetch\b|class AdminApiError/, '不直接使用/重实现传输层');
  assert.doesNotMatch(viewCode, /\bfetch\s*\(/, '不直接调用 fetch');
  assert.doesNotMatch(viewCode, /\/admin\/sources/, '无硬编码 /admin/sources 路径');
  assert.doesNotMatch(viewCode, /\bconsole\.(log|info|debug|warn|error)\b|\b(logger|debugger)\b/, '无日志');
  assert.doesNotMatch(viewCode, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, '无硬编码凭据');
});

// ---- Pure helpers ----------------------------------------------------------

test('纯函数：影响范围文案与按 runId 去重更新（内存投影仅三字段）', () => {
  assert.match(helpers.triggerImpactScope('src-1'), /来源 src-1/);
  assert.match(helpers.triggerImpactScope('src-1'), /不会自动发布/);
  assert.match(helpers.triggerImpactScope('   '), /所选来源/);

  const first = helpers.upsertRunRecord([], { ...RUN, extra: 'ignored' });
  assert.deepEqual(first, [RUN], '仅保留 runId/sourceCode/status 三字段');
  assert.deepEqual(Object.keys(first[0]).sort(), ['runId', 'sourceCode', 'status']);

  const second = helpers.upsertRunRecord(first, { ...RUN, sourceCode: 'OTHER', status: 'FAILED' });
  assert.equal(second.length, 1, '同 runId 重放不新增记录');
  assert.equal(second[0].status, 'FAILED', '同 runId 更新为真实状态');
  assert.equal(second[0].sourceCode, 'OTHER');

  const third = helpers.upsertRunRecord(second, { ...SUCCESS_RUN, runId: 'run-2' });
  assert.equal(third.length, 2, '新 runId 新增记录');
  assert.equal(third[0].runId, 'run-2', '新记录置顶');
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
    'export const useRoute = () => ({ params: {} });',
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
    pushes: globalThis.__pushes,
    routes: globalThis.__routes,
  };
  const store = new Map();
  globalThis.fetch = fetchImpl;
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

async function loadView({ fetchImpl }) {
  const globals = installGlobals(fetchImpl);
  let runtime = setupRuntime
    .replace("from 'vue'", `from '${vueStubUrl()}'`)
    .replace("from 'vue-router'", `from '${routerStubUrl()}'`)
    .replace("from '../admin/sourceClient'", `from '${dataUrl(clientRuntime)}'`);
  const merged = helperRuntime.replace(/^\s*import[^;]+;/m, '') + '\n' + runtime;
  const instrumented = merged + `
export const __test = {
  sourceId, idempotencyKey, records, triggerError, panelOpen, panelError,
  confirmChecked, submitting, pendingSourceId, pendingKey, pendingImpact,
  requestTrigger, closePanel, cancelTrigger, confirmTrigger, onPanelKeydown,
  triggerErrorMessage,
};
`;
  const mod = await import(dataUrl(`${instrumented}\n// env ${envCounter += 1}`));
  return { t: mod.__test, store: globals.store, restore: globals.restore };
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function errorEnvelope(status, code, message) {
  return {
    code: code ?? 'ERROR',
    message: message ?? `错误 ${status}`,
    details: [],
    requestId: `req-${status}`,
    retryable: false,
  };
}

async function triggerWithStatus(status, body) {
  const calls = [];
  const env = await loadView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(status, body);
    },
  });
  const t = env.t;
  t.sourceId.value = 'src-1';
  t.idempotencyKey.value = KEY;
  t.requestTrigger();
  assert.equal(t.panelOpen.value, true, '校验通过后打开二次确认面板');
  t.confirmChecked.value = true;
  await t.confirmTrigger();
  return { env, calls };
}

// ---- Runtime: trigger success ---------------------------------------------

test('mock 202 RUNNING：确认后 POST /admin/sources/src-1/runs 并记录真实 RUNNING', async () => {
  const { env, calls } = await triggerWithStatus(202, RUN);
  try {
    const t = env.t;
    assert.equal(calls.length, 1);
    assert.equal(calls[0].input, '/admin/sources/src-1/runs');
    assert.equal(calls[0].init.method, 'POST');
    assert.equal(calls[0].init.headers.get('Idempotency-Key'), KEY);
    assert.equal(calls[0].init.body, undefined, '无请求体');
    assert.deepEqual(t.records.value, [RUN]);
    assert.equal(t.panelOpen.value, false, '成功后关闭面板');
    assert.equal(t.panelError.value, '');
    assert.equal(t.submitting.value, false);
    assert.equal(t.confirmChecked.value, false, '关闭后重置不预勾');
    assert.deepEqual(globalThis.__pushes, []);
    assert.deepEqual(globalThis.__routes, []);
    assert.equal(env.store.size, 0, '不落本地存储');
  } finally {
    env.restore();
  }
});

test('mock 200 SUCCESS：同键重放返回真实终态并更新记录状态', async () => {
  const calls = [];
  let current = RUN;
  const env = await loadView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(200, current);
    },
  });
  try {
    const t = env.t;
    t.sourceId.value = 'src-1';
    t.idempotencyKey.value = KEY;
    t.requestTrigger();
    t.confirmChecked.value = true;
    await t.confirmTrigger();
    assert.equal(t.records.value[0].status, 'RUNNING');

    current = SUCCESS_RUN;
    t.requestTrigger();
    t.confirmChecked.value = true;
    await t.confirmTrigger();
    assert.equal(calls.length, 2);
    assert.equal(t.records.value.length, 1, '同 runId 不重复记录');
    assert.equal(t.records.value[0].status, 'SUCCESS', '列表显示真实终态');
    assert.equal(t.records.value[0].runId, RUN.runId);
    assert.equal(t.panelOpen.value, false);
  } finally {
    env.restore();
  }
});

// ---- Runtime: validation ---------------------------------------------------

test('非法输入：sourceRunPath/normalizeIdempotencyKey 失败不发请求、不打开面板、不改变记录', async () => {
  const calls = [];
  const env = await loadView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(202, RUN);
    },
  });
  try {
    const t = env.t;
    const cases = [
      { source: '', key: KEY, expect: /来源 ID/ },
      { source: '   ', key: KEY, expect: /来源 ID/ },
      { source: 's'.repeat(65), key: KEY, expect: /来源 ID/ },
      { source: 'src-1', key: 'short', expect: /幂等键/ },
      { source: 'src-1', key: `${KEY}!`, expect: /幂等键/ },
    ];
    for (const c of cases) {
      t.sourceId.value = c.source;
      t.idempotencyKey.value = c.key;
      t.requestTrigger();
      assert.match(t.triggerError.value, c.expect, `非法输入 ${c.source}/${c.key} 报错`);
      assert.equal(t.panelOpen.value, false, '校验失败不打开确认面板');
      assert.equal(t.records.value.length, 0);
    }
    assert.equal(calls.length, 0, '校验失败不发请求');
  } finally {
    env.restore();
  }
});

test('未勾选授权不提交：confirmTrigger 直接返回，不发请求', async () => {
  const calls = [];
  const env = await loadView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(202, RUN);
    },
  });
  try {
    const t = env.t;
    t.sourceId.value = 'src-1';
    t.idempotencyKey.value = KEY;
    t.requestTrigger();
    assert.equal(t.confirmChecked.value, false, '默认不预勾');
    await t.confirmTrigger();
    assert.equal(calls.length, 0, '未勾选不发请求');
    assert.equal(t.panelOpen.value, true, '面板保持打开');
    assert.equal(t.records.value.length, 0);
  } finally {
    env.restore();
  }
});

// ---- Runtime: failure classification --------------------------------------

test('409 SOURCE_LOCKED：分类文案且本地列表不变', async () => {
  const { env, calls } = await triggerWithStatus(409, errorEnvelope(409, 'SOURCE_LOCKED', '该来源正在采集'));
  try {
    const t = env.t;
    assert.equal(calls.length, 1);
    assert.match(t.panelError.value, /SOURCE_LOCKED/);
    assert.match(t.panelError.value, /本地记录未改变/);
    assert.deepEqual(t.records.value, []);
    assert.equal(t.panelOpen.value, true, '失败保持面板以便重试');
    assert.equal(t.submitting.value, false);
  } finally {
    env.restore();
  }
});

test('409 IDEMPOTENCY_KEY_REUSED：分类文案且本地列表不变', async () => {
  const { env, calls } = await triggerWithStatus(409, errorEnvelope(409, 'IDEMPOTENCY_KEY_REUSED', '幂等键冲突'));
  try {
    const t = env.t;
    assert.equal(calls.length, 1);
    assert.match(t.panelError.value, /IDEMPOTENCY_KEY_REUSED/);
    assert.match(t.panelError.value, /本地记录未改变/);
    assert.deepEqual(t.records.value, []);
  } finally {
    env.restore();
  }
});

test('404/403/400 分类文案且本地列表不变', async () => {
  const cases = [
    { status: 404, code: 'SOURCE_NOT_FOUND', expect: /采集来源不存在或已停用/ },
    { status: 403, code: 'FORBIDDEN', expect: /无权限手动触发采集/ },
    { status: 400, code: 'VALIDATION_ERROR', expect: /请求无效（400）/ },
  ];
  for (const { status, code, expect } of cases) {
    const { env, calls } = await triggerWithStatus(status, errorEnvelope(status, code));
    try {
      const t = env.t;
      assert.equal(calls.length, 1, `${status} 仅发一次请求`);
      assert.match(t.panelError.value, expect, `${status} ${code} 分类文案`);
      assert.deepEqual(t.records.value, [], `${status} 本地列表不变`);
      assert.equal(t.submitting.value, false);
    } finally {
      env.restore();
    }
  }
});

test('401：清令牌后跳 /login，本地列表不变', async () => {
  const runtimeToken = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const env = await loadView({
    fetchImpl: async () => response(401, errorEnvelope(401, 'UNAUTHORIZED', '登录已过期')),
  });
  try {
    env.store.set('adminAccessToken', runtimeToken);
    env.store.set('adminAccessTokenExpiresAt', String(Date.now() + 60000));
    const t = env.t;
    t.sourceId.value = 'src-1';
    t.idempotencyKey.value = KEY;
    t.requestTrigger();
    t.confirmChecked.value = true;
    await t.confirmTrigger();
    assert.match(t.panelError.value, /登录状态已失效/);
    assert.deepEqual(globalThis.__routes, ['/login']);
    assert.equal(env.store.has('adminAccessToken'), false, '401 清除令牌');
    assert.deepEqual(t.records.value, []);
    assert.equal(t.submitting.value, false);
  } finally {
    env.restore();
  }
});

// ---- Runtime: Esc / focus / cancel ----------------------------------------

test('Esc 关闭面板并归还焦点；取消不提交', async () => {
  const calls = [];
  const env = await loadView({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(202, RUN);
    },
  });
  try {
    const t = env.t;
    const opener = { focus() { this.focused = true; } };
    t.sourceId.value = 'src-1';
    t.idempotencyKey.value = KEY;
    t.requestTrigger({ currentTarget: opener });
    assert.equal(t.panelOpen.value, true);
    t.onPanelKeydown({ key: 'Escape', preventDefault() {} });
    await Promise.resolve();
    assert.equal(t.panelOpen.value, false, 'Esc 关闭面板');
    assert.equal(opener.focused, true, '焦点归还触发按钮');
    assert.equal(calls.length, 0);

    t.requestTrigger({ currentTarget: opener });
    t.cancelTrigger();
    await Promise.resolve();
    assert.equal(t.panelOpen.value, false, '取消关闭面板');
    assert.equal(calls.length, 0, '取消不发请求');
  } finally {
    env.restore();
  }
});
