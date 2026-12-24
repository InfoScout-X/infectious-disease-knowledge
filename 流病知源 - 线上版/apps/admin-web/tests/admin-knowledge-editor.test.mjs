import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const routerPath = path.join(srcDir, 'router', 'index.ts');
const viewPath = path.join(srcDir, 'views', 'KnowledgeVersionView.vue');
const clientPath = path.join(srcDir, 'admin', 'knowledgeClient.ts');
const apiPath = path.join(srcDir, 'admin', 'apiClient.ts');

const read = (p) => readFileSync(p, 'utf8');
const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;

const view = read(viewPath);
const router = read(routerPath);
const clientSource = read(clientPath);
const apiSource = read(apiPath);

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

const ID = '0193f6b0-1111-7222-8333-444455556666';
const VERSION_PATH = `/admin/knowledge/articles/${ID}/versions/3`;
const TRANSITIONS_PATH = `${VERSION_PATH}/transitions`;

const citation = (extra = {}) => ({
  title: 'WHO 登革热事实清单',
  publisher: 'WHO',
  url: 'https://www.who.int/news-room/fact-sheets/detail/dengue-and-severe-dengue',
  ...extra,
});
const content = () => ({
  schemaVersion: 1,
  sections: [
    {
      key: 'ORIGIN', title: '前世：病原与发现',
      contentMd: '登革热由登革病毒引起，主要通过埃及伊蚊和白纹伊蚊叮咬传播。',
      order: 1, citations: [citation()],
    },
    {
      key: 'SYMPTOMS', title: '常见症状',
      contentMd: '典型表现为突发高热、头痛、眼眶后痛、肌肉和关节痛。',
      order: 2, citations: [],
    },
  ],
  timeline: [
    {
      id: 'evt_002', year: 1906, month: null, day: null, datePrecision: 'YEAR',
      title: '蚊媒传播作用得到证实', description: '描述', significance: '意义',
      citations: [citation()],
    },
    {
      id: 'evt_001', year: 1906, month: 3, day: null, datePrecision: 'MONTH',
      title: '更早记录', description: '描述', significance: '意义', citations: [],
    },
  ],
});
const detailBody = (extra = {}) => ({
  articleId: ID,
  version: 3,
  state: 'DRAFT',
  title: '登革热科普',
  summary: '登革热由登革病毒引起。',
  content: content(),
  changeNote: '初始草稿',
  lockVersion: 7,
  publishedVersion: null,
  updatedAt: '2026-12-17T10:35:00.000Z',
  ...extra,
});

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

function errorBody(status) {
  const map = {
    400: { code: 'VALIDATION_ERROR', message: '字段校验失败' },
    401: { code: 'UNAUTHORIZED', message: '登录已过期' },
    403: { code: 'FORBIDDEN', message: '无权限' },
    404: { code: 'ARTICLE_NOT_FOUND', message: '未找到版本' },
    409: { code: 'OPTIMISTIC_LOCK_CONFLICT', message: '版本冲突' },
  };
  return { ...map[status], details: [], requestId: 'a'.repeat(32), retryable: false };
}

// ---- Route registration ---------------------------------------------------

test('router registers /knowledge/:articleId/versions/:version (admin-knowledge-version) uniquely', () => {
  const { source, blocks } = routeBlocks();
  const paths = blocks.map((r) => r.path);
  const names = blocks.map((r) => r.block.match(/\bname\s*:\s*(['"])(.*?)\1/)).filter(Boolean).map((m) => m[2]);
  assert.equal(new Set(paths).size, paths.length, 'route paths must be unique');
  assert.equal(new Set(names).size, names.length, 'route names must be unique');

  for (const p of ['/', '/knowledge', '/login', '/:pathMatch(.*)*']) {
    assert.ok(blocks.some((r) => r.path === p), `route '${p}' must remain registered`);
  }
  const route = blocks.find((r) => r.path === '/knowledge/:articleId/versions/:version');
  assert.ok(route, 'route /knowledge/:articleId/versions/:version must be registered');
  assert.match(route.block, /\bname\s*:\s*['"]admin-knowledge-version['"]/, 'route name must be admin-knowledge-version');
  const component = route.block.match(/\bcomponent\s*:\s*([A-Za-z_$][\w$]*)/);
  assert.ok(component, 'version route must reference a component identifier');
  const importMatch = source.match(new RegExp(`import\\s+${component[1]}\\s+from\\s+['"]([^'"]+)['"]`));
  assert.ok(importMatch, 'version component must be imported');
  assert.equal(resolveLocalImport(routerPath, importMatch[1]), viewPath, 'version component resolves to KnowledgeVersionView.vue');
});

// ---- Static view structure ------------------------------------------------

test('template: WeUI structure, state/publishedVersion/sections/timeline/citations bindings and explicit 无线上版本', () => {
  assert.ok(existsSync(viewPath), 'KnowledgeVersionView.vue must exist');
  const template = view.slice(0, view.indexOf('<script'));
  for (const cls of ['weui-cells', 'weui-cell', 'weui-btn', 'weui-cells_form', 'weui-input', 'weui-textarea', 'weui-select', 'weui-label']) {
    assert.ok(template.includes(cls), `template must use WeUI class ${cls}`);
  }
  for (const field of ['detail.state', 'publishedLabel', 'draftSections', 'displayTimeline', 'citation.title', 'citation.publisher', 'citation.url', 'detail.lockVersion']) {
    assert.ok(template.includes(field), `template must bind ${field}`);
  }
  assert.match(view, /无线上版本/, 'null publishedVersion is explicitly labelled 无线上版本');
  assert.match(template, /:aria-expanded=/, 'expandable disclosures expose aria-expanded');
  assert.match(template, /:aria-controls=/, 'expandable disclosures expose aria-controls');
  assert.match(template, /:id="`kv-section-body-\$\{section\.key\}`"/, 'section disclosure target id');
  assert.match(template, /:aria-label=/, 'controls expose accessible names');
  assert.ok(/role="alert"/.test(template), 'error bar present');
});

test('static: no pre-checked authorization, risky confirm dialog, Esc/close and focus return hooks', () => {
  const template = view.slice(0, view.indexOf('<script'));
  const setup = view.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  // Confirmation gate: checkbox is never pre-checked and confirm is disabled until checked.
  assert.match(template, /role="dialog"[\s\S]{0,160}aria-modal="true"/, 'panel is a modal dialog');
  assert.match(template, /role="alertdialog"/, 'risky action uses a confirmation alertdialog');
  assert.match(template, /:checked="false"/, 'checkbox is not pre-checked');
  assert.match(template, /:disabled="!confirmChecked/, 'confirm button requires explicit check');
  assert.match(setup, /const confirmChecked = ref\(false\)/, 'confirmation starts unchecked');
  assert.match(setup, /confirmChecked\.value = false/, 'confirmation resets unchecked');
  assert.match(setup, /!confirmChecked\.value/, 'gate also enforced in script');
  // High-risk actions show impact scope.
  assert.match(template, /影响范围：/, 'impact scope is shown before confirmation');
  assert.match(setup, /isHighRiskAction\(pendingAction\.value\) \? '高风险动作'/, 'PUBLISH/WITHDRAW flagged as high risk');
  // Esc closes and focus returns to opener.
  assert.match(template, /@keydown\.esc="closePanel\(\)"/, 'panel handles Esc');
  assert.match(setup, /event\.key === 'Escape'/, 'global Esc hook');
  assert.match(setup, /lastFocused\.value[\s\S]{0,120}focus\(\)/, 'focus restored to opener');
  // All template closePanel bindings are explicit calls (no event forwarded to boolean force).
  const bindings = [...template.matchAll(/(?:@[\w.]+)="(closePanel[^"]*)"/g)].map((m) => m[1]);
  assert.ok(bindings.length >= 3, 'closePanel bindings present (backdrop, Esc, close button)');
  for (const binding of bindings) {
    assert.equal(binding, 'closePanel()', `binding must call closePanel() without forwarding the event: ${binding}`);
  }
  assert.match(setup, /closePanel\(true\)/, 'successful transition force-closes the panel');
});

test('static: reuses step-1 pure functions/wrappers, no draft caching, no logging or credentials', () => {
  const setup = view.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  assert.match(setup, /buildUpdateDraftPayload\(/, 'PUT uses step-1 buildUpdateDraftPayload');
  assert.match(setup, /buildTransitionPayload\(/, 'POST uses step-1 buildTransitionPayload');
  assert.match(setup, /getArticleVersion\(/, 'GET uses step-1 wrapper');
  assert.match(setup, /saveArticleDraft\(/, 'PUT uses step-1 wrapper');
  assert.match(setup, /transitionArticleVersion\(/, 'POST uses step-1 wrapper');
  assert.doesNotMatch(view, /export function buildUpdateDraftPayload|export function buildTransitionPayload/, 'no reimplementation of step-1 builders');
  const code = stripComments(view);
  assert.doesNotMatch(code, /\badminFetch\b|class AdminApiError/, 'no reimplementation of transport/errors');
  assert.doesNotMatch(code, /localStorage|sessionStorage|indexedDB/, 'drafts are never cached in storage');
  assert.doesNotMatch(code, /console\.(log|info|debug|warn|error)|\b(logger|debugger)\b/);
  assert.doesNotMatch(code, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, 'no credential literals');
  // The client is still the step-1 module reusing adminFetch.
  assert.match(clientSource, /adminFetch<AdminKnowledgeVersionDetail>/, 'client reuses adminFetch');
  assert.match(clientSource, /adminFetch<AdminKnowledgeTransitionResponse>/, 'client reuses adminFetch');
});

// ---- Pure helpers ----------------------------------------------------------

const helperRuntime = strip(view.match(/<script lang="ts">([\s\S]*?)<\/script>/)[1], viewPath);
const helpers = await import(dataUrl(helperRuntime));

test('normal script block exposes pure helpers with no runtime imports', () => {
  assert.doesNotMatch(helperRuntime, /^\s*import\s/m, 'runtime helpers have no runtime imports');
  for (const fn of [
    'isAuthError', 'isForbidden', 'isBadRequest', 'isConflict', 'isNotFound',
    'isHighRiskAction', 'allowedActions', 'isEditableState', 'publishedVersionLabel',
    'isHttpsUrl', 'formatTimelineDate', 'sortTimeline', 'operationErrorMessage',
    'loadErrorMessage', 'impactScope',
  ]) {
    assert.equal(typeof helpers[fn], 'function', `${fn} must be an exported function`);
  }
  assert.equal(helpers.NOTE_MAX, 300);
});

test('status classifiers and state machine helpers cover exact boundaries', () => {
  assert.equal(helpers.isAuthError(401), true);
  assert.equal(helpers.isAuthError(403), false);
  assert.equal(helpers.isForbidden(403), true);
  assert.equal(helpers.isBadRequest(400), true);
  assert.equal(helpers.isBadRequest(409), false);
  assert.equal(helpers.isConflict(409), true);
  assert.equal(helpers.isConflict(400), false);
  assert.equal(helpers.isNotFound(404), true);
  assert.equal(helpers.isNotFound(409), false);

  assert.deepEqual(helpers.allowedActions('DRAFT'), ['SUBMIT_REVIEW']);
  assert.deepEqual(helpers.allowedActions('IN_REVIEW'), ['REQUEST_CHANGES', 'PUBLISH']);
  assert.deepEqual(helpers.allowedActions('PUBLISHED'), ['WITHDRAW']);
  assert.deepEqual(helpers.allowedActions('SUPERSEDED'), []);
  assert.deepEqual(helpers.allowedActions('WITHDRAWN'), []);

  assert.equal(helpers.isEditableState('DRAFT'), true);
  assert.equal(helpers.isEditableState('IN_REVIEW'), true);
  assert.equal(helpers.isEditableState('PUBLISHED'), false);
  assert.equal(helpers.isEditableState('WITHDRAWN'), false);

  assert.equal(helpers.isHighRiskAction('PUBLISH'), true);
  assert.equal(helpers.isHighRiskAction('WITHDRAW'), true);
  assert.equal(helpers.isHighRiskAction('SUBMIT_REVIEW'), false);
  assert.equal(helpers.isHighRiskAction('REQUEST_CHANGES'), false);
  assert.equal(helpers.isHighRiskAction(null), false);

  assert.equal(helpers.publishedVersionLabel(null), '无线上版本');
  assert.equal(helpers.publishedVersionLabel(undefined), '无线上版本');
  assert.equal(helpers.publishedVersionLabel(0), 'v0');
  assert.equal(helpers.publishedVersionLabel(3), 'v3');
});

test('timeline formatting, sorting, https check and classified error messages', () => {
  assert.equal(helpers.isHttpsUrl('https://example.test/a'), true);
  assert.equal(helpers.isHttpsUrl('http://example.test/a'), false);
  assert.equal(helpers.isHttpsUrl('javascript:alert(1)'), false);
  assert.equal(helpers.isHttpsUrl(null), false);
  assert.equal(helpers.isHttpsUrl(42), false);

  assert.equal(helpers.formatTimelineDate({ year: 1899, month: null, day: null, datePrecision: 'YEAR' }), '1899 年');
  assert.equal(helpers.formatTimelineDate({ year: 1899, month: null, day: null, datePrecision: 'APPROX' }), '约 1899 年');
  assert.equal(helpers.formatTimelineDate({ year: 1906, month: 3, day: null, datePrecision: 'MONTH' }), '1906 年 3 月');
  assert.equal(helpers.formatTimelineDate({ year: 1906, month: 3, day: 5, datePrecision: 'DAY' }), '1906 年 3 月 5 日');
  assert.equal(helpers.formatTimelineDate({ year: -1, month: null, day: null, datePrecision: 'YEAR' }), '公元前 1 年');

  const events = content().timeline;
  const sorted = helpers.sortTimeline(events);
  assert.deepEqual(sorted.map((e) => e.id), ['evt_002', 'evt_001'], 'month ?? 0 sorts YEAR before MONTH');
  assert.deepEqual(events.map((e) => e.id), ['evt_002', 'evt_001'], 'sortTimeline never mutates its input');
  const tied = [
    { ...events[0], id: 'b' }, { ...events[0], id: 'a' }, { ...events[0], id: 'c' },
  ];
  assert.deepEqual(helpers.sortTimeline(tied).map((e) => e.id), ['a', 'b', 'c'], 'id ASC tiebreak');

  assert.match(helpers.operationErrorMessage(409, 'x'), /版本冲突/);
  assert.match(helpers.operationErrorMessage(409, 'x'), /本地状态未改变/);
  assert.match(helpers.operationErrorMessage(403, 'x'), /无权限执行该操作/);
  assert.match(helpers.operationErrorMessage(400, '字段错'), /请求无效（400）：字段错/);
  assert.match(helpers.operationErrorMessage(401, 'x'), /登录状态已失效/);
  assert.equal(helpers.operationErrorMessage(500, '服务异常'), '服务异常');

  assert.match(helpers.loadErrorMessage(401, 'x'), /登录状态已失效/);
  assert.match(helpers.loadErrorMessage(403, 'x'), /无权限查看/);
  assert.match(helpers.loadErrorMessage(404, 'x'), /版本不存在/);
  assert.match(helpers.loadErrorMessage(400, '坏请求'), /请求无效（400）：坏请求/);
  assert.equal(helpers.loadErrorMessage(500, '服务异常'), '服务异常');

  const publishImpact = helpers.impactScope('PUBLISH', { version: 3, title: '标题', publishedVersion: 2 });
  assert.match(publishImpact, /取代/);
  assert.match(helpers.impactScope('PUBLISH', { version: 3, title: '标题', publishedVersion: null }), /当前无线上版本/);
  assert.match(helpers.impactScope('WITHDRAW', { version: 3, title: '标题', publishedVersion: 3 }), /撤回/);
  assert.match(helpers.impactScope('WITHDRAW', { version: 3, title: '标题', publishedVersion: 3 }), /不会自动恢复旧版/);
  assert.match(helpers.impactScope('REQUEST_CHANGES', { version: 3, title: '标题', publishedVersion: null }), /DRAFT/);
  assert.match(helpers.impactScope('SUBMIT_REVIEW', { version: 3, title: '标题', publishedVersion: null }), /IN_REVIEW/);
});

// ---- Runtime harness: real client + view setup under mocked fetch ----------

let envCounter = 0;

async function loadViewModule({ fetchImpl, params = { articleId: ID, version: '3' } }) {
  const apiRuntime = strip(apiSource, apiPath);
  const clientRuntime = strip(clientSource, clientPath)
    .replace("from './apiClient'", `from '${dataUrl(apiRuntime)}'`);
  let setupRuntime = strip(
    view.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1],
    viewPath,
  );
  const vueStub = dataUrl(
    [
      'export const ref = (v) => ({ value: v });',
      'export const computed = (f) => ({ get value() { return f(); } });',
      'export const nextTick = (f) => Promise.resolve().then(f);',
      'export const onMounted = () => {};',
      'export const onUnmounted = () => {};',
      'export const onActivated = () => {};',
    ].join('\n'),
  );
  const routerStub = dataUrl(
    [
      'export const useRoute = () => ({ params: globalThis.__params || {} });',
      'export const useRouter = () => ({ replace: async (p) => { globalThis.__routes = (globalThis.__routes || []).concat(p); } });',
    ].join('\n'),
  );
  setupRuntime = setupRuntime
    .replace("from 'vue'", `from '${vueStub}'`)
    .replace("from 'vue-router'", `from '${routerStub}'`)
    .replace("from '../admin/knowledgeClient'", `from '${dataUrl(clientRuntime)}'`);

  // Merge pure helpers into the same module scope as setup logic (Vue SFC
  // <script> and <script setup> share one scope at build time).
  const merged = helperRuntime.replace(/^\s*import[^;]+;/m, '') + '\n' + setupRuntime;
  const instrumented = merged + `
export const __test = {
  detail, loading, loadError, title, summary, changeNote, draftSections, saving, saveError,
  expanded, panelOpen, selectedAction, note, pendingAction, confirmChecked, submitting,
  panelError, lastFocused, editable, allowed, displayTimeline, publishedLabel,
  pendingRiskLabel, pendingImpact, loadDetail, saveDraft, openPanel, closePanel,
  requestTransition, cancelTransition, confirmTransition, onPanelKeydown, toggleExpanded,
};
`;
  const prevFetch = globalThis.fetch;
  const prevStorage = globalThis.sessionStorage;
  const prevWindow = globalThis.window;
  const prevParams = globalThis.__params;
  globalThis.fetch = fetchImpl;
  globalThis.__routes = [];
  globalThis.__params = params;
  const store = new Map();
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
  const mod = await import(dataUrl(`${instrumented}\n// env ${envCounter += 1}`));
  return {
    t: mod.__test,
    store,
    restore() {
      globalThis.fetch = prevFetch;
      globalThis.__params = prevParams;
      if (prevStorage === undefined) delete globalThis.sessionStorage;
      else Object.defineProperty(globalThis, 'sessionStorage', { value: prevStorage, configurable: true });
      if (prevWindow === undefined) delete globalThis.window;
      else Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
    },
  };
}

function transitionBody(state, publishedVersion) {
  return {
    articleId: ID,
    version: 3,
    state,
    articlePublishedVersion: publishedVersion,
    draftVersion: state === 'IN_REVIEW' ? 3 : null,
    indexEpoch: state === 'PUBLISHED' ? 14 : null,
  };
}

test('成功：DRAFT→IN_REVIEW→PUBLISHED mock 200，载荷含 lockVersion/note，状态与 publishedVersion 更新', async () => {
  const calls = [];
  const env = await loadViewModule({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (init?.method === 'POST') {
        const body = JSON.parse(init.body);
        if (body.action === 'SUBMIT_REVIEW') return response(200, transitionBody('IN_REVIEW', null));
        if (body.action === 'PUBLISH') return response(200, transitionBody('PUBLISHED', 3));
      }
      return response(200, detailBody());
    },
  });
  try {
    const t = env.t;
    await t.loadDetail();
    assert.equal(t.detail.value.state, 'DRAFT');
    assert.equal(t.publishedLabel.value, '无线上版本');
    assert.deepEqual(t.displayTimeline.value.map((e) => e.id), ['evt_002', 'evt_001']);
    assert.deepEqual(t.allowed.value, ['SUBMIT_REVIEW']);
    assert.equal(t.editable.value, true);
    assert.equal(calls[0].input, VERSION_PATH);

    const opener = { focus() { this.focused = true; } };
    t.openPanel({ currentTarget: opener });
    assert.equal(t.panelOpen.value, true);
    assert.equal(t.selectedAction.value, 'SUBMIT_REVIEW');
    t.requestTransition();
    assert.equal(t.pendingAction.value, 'SUBMIT_REVIEW');
    assert.equal(t.pendingRiskLabel.value, '常规动作');
    t.confirmChecked.value = true;
    await t.confirmTransition();

    const submitCall = calls.find((c) => c.init?.method === 'POST');
    assert.equal(submitCall.input, TRANSITIONS_PATH);
    assert.deepEqual(JSON.parse(submitCall.init.body), {
      action: 'SUBMIT_REVIEW', lockVersion: 7, note: null,
    });
    assert.equal(t.detail.value.state, 'IN_REVIEW');
    assert.equal(t.detail.value.lockVersion, 8);
    assert.equal(t.panelOpen.value, false);
    assert.equal(opener.focused, true, 'focus returned after successful transition');
    assert.deepEqual(t.allowed.value, ['REQUEST_CHANGES', 'PUBLISH']);

    // IN_REVIEW -> PUBLISHED with an explicit note.
    t.openPanel({ currentTarget: opener });
    assert.equal(t.selectedAction.value, 'REQUEST_CHANGES', 'default action is first allowed');
    t.selectedAction.value = 'PUBLISH';
    t.note.value = '  引用与措辞已复核  ';
    t.requestTransition();
    assert.equal(t.pendingAction.value, 'PUBLISH');
    assert.equal(t.pendingRiskLabel.value, '高风险动作');
    assert.match(t.pendingImpact.value, /将发布为线上版本/);
    // Gate: unchecked confirmation never submits.
    t.confirmChecked.value = false;
    const before = calls.length;
    await t.confirmTransition();
    assert.equal(calls.length, before, 'unchecked confirmation must not submit');
    assert.equal(t.pendingAction.value, 'PUBLISH');
    assert.equal(t.panelOpen.value, true);

    t.confirmChecked.value = true;
    await t.confirmTransition();
    const publishCall = calls.filter((c) => c.init?.method === 'POST').pop();
    assert.equal(publishCall.input, TRANSITIONS_PATH);
    assert.deepEqual(JSON.parse(publishCall.init.body), {
      action: 'PUBLISH', lockVersion: 8, note: '引用与措辞已复核',
    });
    assert.equal(t.detail.value.state, 'PUBLISHED');
    assert.equal(t.detail.value.publishedVersion, 3);
    assert.equal(t.detail.value.lockVersion, 9);
    assert.equal(t.publishedLabel.value, 'v3');
    assert.equal(t.editable.value, false, 'published version is not editable in place');
    assert.deepEqual(t.allowed.value, ['WITHDRAW']);
  } finally {
    env.restore();
  }
});

test('成功：PUBLISHED→WITHDRAWN 缺 note 被拒，补 note 后 mock 200 并清空 publishedVersion', async () => {
  const calls = [];
  const env = await loadViewModule({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (init?.method === 'POST') return response(200, transitionBody('WITHDRAWN', null));
      return response(200, detailBody({ state: 'PUBLISHED', publishedVersion: 3, lockVersion: 9 }));
    },
  });
  try {
    const t = env.t;
    await t.loadDetail();
    assert.equal(t.publishedLabel.value, 'v3');
    assert.equal(t.editable.value, false);
    t.openPanel({ currentTarget: { focus() {} } });
    assert.equal(t.selectedAction.value, 'WITHDRAW');
    // Missing/blank note is rejected before any network call.
    t.requestTransition();
    assert.match(t.panelError.value, /必须填写说明/);
    assert.equal(t.pendingAction.value, null);
    assert.equal(calls.some((c) => c.init?.method === 'POST'), false);
    t.note.value = '   ';
    t.requestTransition();
    assert.match(t.panelError.value, /必须填写说明/);
    assert.equal(t.pendingAction.value, null);

    t.note.value = '  内容有误  ';
    t.requestTransition();
    assert.equal(t.pendingAction.value, 'WITHDRAW');
    assert.equal(t.pendingRiskLabel.value, '高风险动作');
    assert.match(t.pendingImpact.value, /撤回/);
    assert.match(t.pendingImpact.value, /不会自动恢复旧版/);
    t.confirmChecked.value = true;
    await t.confirmTransition();

    const post = calls.filter((c) => c.init?.method === 'POST').pop();
    assert.equal(post.input, TRANSITIONS_PATH);
    assert.deepEqual(JSON.parse(post.init.body), {
      action: 'WITHDRAW', lockVersion: 9, note: '内容有误',
    });
    assert.equal(t.detail.value.state, 'WITHDRAWN');
    assert.equal(t.detail.value.publishedVersion, null);
    assert.equal(t.detail.value.lockVersion, 10);
    assert.equal(t.publishedLabel.value, '无线上版本');
    assert.equal(t.panelOpen.value, false);
  } finally {
    env.restore();
  }
});

test('成功：REQUEST_CHANGES 缺 note 被拒，带 note 载荷正确并回到 DRAFT', async () => {
  const calls = [];
  const env = await loadViewModule({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (init?.method === 'POST') return response(200, transitionBody('DRAFT', null));
      return response(200, detailBody({ state: 'IN_REVIEW', lockVersion: 8 }));
    },
  });
  try {
    const t = env.t;
    await t.loadDetail();
    t.openPanel({ currentTarget: { focus() {} } });
    assert.equal(t.selectedAction.value, 'REQUEST_CHANGES');
    t.requestTransition();
    assert.match(t.panelError.value, /必须填写说明/);
    assert.equal(t.pendingAction.value, null);
    assert.equal(calls.some((c) => c.init?.method === 'POST'), false);

    t.note.value = '请补充权威出处';
    t.requestTransition();
    assert.equal(t.pendingAction.value, 'REQUEST_CHANGES');
    t.confirmChecked.value = true;
    await t.confirmTransition();
    const post = calls.filter((c) => c.init?.method === 'POST').pop();
    assert.deepEqual(JSON.parse(post.init.body), {
      action: 'REQUEST_CHANGES', lockVersion: 8, note: '请补充权威出处',
    });
    assert.equal(t.detail.value.state, 'DRAFT');
    assert.equal(t.detail.value.lockVersion, 9);
    assert.equal(t.editable.value, true);
  } finally {
    env.restore();
  }
});

test('成功：PUT 用 buildUpdateDraftPayload 全量替换 title/summary/content/changeNote', async () => {
  const calls = [];
  const env = await loadViewModule({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (init?.method === 'PUT') {
        const body = JSON.parse(init.body);
        return response(200, detailBody({
          title: body.title,
          summary: body.summary,
          content: body.content,
          changeNote: body.changeNote,
          lockVersion: 8,
        }));
      }
      return response(200, detailBody());
    },
  });
  try {
    const t = env.t;
    await t.loadDetail();
    t.title.value = '  新标题  ';
    t.summary.value = '  新摘要  ';
    t.changeNote.value = '  补充说明  ';
    t.draftSections.value[0].title = '新章节标题';
    t.draftSections.value[0].contentMd = '新的正文内容，已补充权威出处。';
    await t.saveDraft();

    const put = calls.find((c) => c.init?.method === 'PUT');
    assert.equal(put.input, VERSION_PATH);
    const body = JSON.parse(put.init.body);
    assert.deepEqual(Object.keys(body).sort(), ['changeNote', 'content', 'lockVersion', 'summary', 'title']);
    assert.equal(body.lockVersion, 7);
    assert.equal(body.title, '新标题');
    assert.equal(body.summary, '新摘要');
    assert.equal(body.changeNote, '补充说明');
    assert.equal(body.content.schemaVersion, 1);
    assert.equal(body.content.sections.length, 2);
    assert.equal(body.content.sections[0].title, '新章节标题');
    assert.equal(body.content.sections[0].contentMd, '新的正文内容，已补充权威出处。');
    assert.deepEqual(body.content.sections[0].citations, [citation()]);
    assert.equal(body.content.timeline.length, 2, 'timeline preserved on full replacement');
    assert.equal(t.detail.value.lockVersion, 8);
    assert.equal(t.detail.value.title, '新标题');
    assert.equal(t.saveError.value, '');
    // Draft text is never cached in storage.
    assert.equal([...env.store.values()].some((v) => String(v).includes('新标题')), false, 'no draft cached');
  } finally {
    env.restore();
  }
});

test('失败：PUT 校验错误（空标题）不发请求并给出文案', async () => {
  const calls = [];
  const env = await loadViewModule({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(200, detailBody());
    },
  });
  try {
    const t = env.t;
    await t.loadDetail();
    t.title.value = '   ';
    await t.saveDraft();
    assert.match(t.saveError.value, /标题/);
    assert.equal(calls.some((c) => c.init?.method === 'PUT'), false);
    assert.equal(t.detail.value.title, '登革热科普', 'local detail unchanged');
  } finally {
    env.restore();
  }
});

test('失败：409/403/400/401 保持本地状态并给出对应文案（POST 流转）', async () => {
  for (const status of [409, 403, 400, 401]) {
    const calls = [];
    const env = await loadViewModule({
      fetchImpl: async (input, init) => {
        calls.push({ input, init });
        if (init?.method === 'POST') return response(status, errorBody(status));
        return response(200, detailBody());
      },
    });
    try {
      env.store.set('adminAccessToken', 'runtime-token');
      env.store.set('adminAccessTokenExpiresAt', String(Date.now() + 60000));
      const t = env.t;
      await t.loadDetail();
      t.openPanel({ currentTarget: { focus() {} } });
      t.selectedAction.value = 'SUBMIT_REVIEW';
      t.requestTransition();
      t.confirmChecked.value = true;
      await t.confirmTransition();

      assert.equal(t.detail.value.state, 'DRAFT', `${status} keeps local state`);
      assert.equal(t.detail.value.lockVersion, 7, `${status} keeps lockVersion`);
      assert.equal(t.panelOpen.value, true, `${status} keeps panel open for retry`);
      assert.equal(t.pendingAction.value, 'SUBMIT_REVIEW');
      if (status === 409) {
        assert.match(t.panelError.value, /版本冲突/);
        assert.match(t.panelError.value, /本地状态未改变/);
      } else if (status === 403) {
        assert.match(t.panelError.value, /无权限执行该操作/);
        assert.match(t.panelError.value, /本地状态未改变/);
      } else if (status === 400) {
        assert.match(t.panelError.value, /请求无效（400）/);
      } else {
        assert.deepEqual(globalThis.__routes, ['/login']);
        assert.equal(env.store.has('adminAccessToken'), false, '401 clears token');
      }
    } finally {
      env.restore();
    }
  }
});

test('失败：409/403/400/401 保持本地状态并给出对应文案（PUT 草稿保存）', async () => {
  for (const status of [409, 403, 400, 401]) {
    const calls = [];
    const env = await loadViewModule({
      fetchImpl: async (input, init) => {
        calls.push({ input, init });
        if (init?.method === 'PUT') return response(status, errorBody(status));
        return response(200, detailBody());
      },
    });
    try {
      env.store.set('adminAccessToken', 'runtime-token');
      env.store.set('adminAccessTokenExpiresAt', String(Date.now() + 60000));
      const t = env.t;
      await t.loadDetail();
      t.title.value = '新标题';
      await t.saveDraft();

      assert.equal(t.detail.value.title, '登革热科普', `${status} keeps local detail`);
      assert.equal(t.detail.value.lockVersion, 7, `${status} keeps lockVersion`);
      assert.equal(t.title.value, '新标题', 'local input is preserved for retry');
      if (status === 409) {
        assert.match(t.saveError.value, /版本冲突/);
        assert.match(t.saveError.value, /本地状态未改变/);
      } else if (status === 403) {
        assert.match(t.saveError.value, /无权限执行该操作/);
      } else if (status === 400) {
        assert.match(t.saveError.value, /请求无效（400）/);
      } else {
        assert.deepEqual(globalThis.__routes, ['/login']);
        assert.equal(env.store.has('adminAccessToken'), false, '401 clears token');
      }
    } finally {
      env.restore();
    }
  }
});

test('失败：GET 详情 404/403/401 分类提示', async () => {
  for (const status of [404, 403, 401]) {
    const env = await loadViewModule({
      fetchImpl: async () => response(status, errorBody(status)),
    });
    try {
      const t = env.t;
      await t.loadDetail();
      assert.equal(t.detail.value, null);
      if (status === 404) {
        assert.match(t.loadError.value, /版本不存在/);
      } else if (status === 403) {
        assert.match(t.loadError.value, /无权限查看/);
      } else {
        assert.match(t.loadError.value, /登录状态已失效/);
        assert.deepEqual(globalThis.__routes, ['/login']);
      }
    } finally {
      env.restore();
    }
  }
});

test('安全：取消二次确认不提交；Esc 关闭面板并归还焦点', async () => {
  const calls = [];
  const env = await loadViewModule({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      return response(200, detailBody());
    },
  });
  try {
    const t = env.t;
    await t.loadDetail();
    const opener = { focus() { this.focused = true; } };
    t.openPanel({ currentTarget: opener });
    t.requestTransition();
    assert.equal(t.pendingAction.value, 'SUBMIT_REVIEW');
    t.cancelTransition();
    assert.equal(t.pendingAction.value, null);
    assert.equal(t.confirmChecked.value, false);

    t.requestTransition();
    t.confirmChecked.value = false;
    await t.confirmTransition();
    assert.equal(t.pendingAction.value, 'SUBMIT_REVIEW', 'unchecked confirmation never submits');
    assert.equal(calls.some((c) => c.init?.method === 'POST'), false, 'no POST sent');

    t.onPanelKeydown({ key: 'Escape', preventDefault() {} });
    await Promise.resolve();
    await Promise.resolve();
    assert.equal(t.panelOpen.value, false);
    assert.equal(t.pendingAction.value, null);
    assert.equal(opener.focused, true, 'focus returned to opener');
  } finally {
    env.restore();
  }
});
