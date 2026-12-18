import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const viewPath = path.join(srcDir, 'views', 'DynamicsReviewView.vue');
const apiPath = path.join(srcDir, 'admin', 'apiClient.ts');
const view = readFileSync(viewPath, 'utf8');
const apiSource = readFileSync(apiPath, 'utf8');

const dataUrl = (source) =>
  `data:text/javascript;base64,${Buffer.from(source).toString('base64')}`;
const strip = (source, url) =>
  stripTypeScriptTypes(source, { mode: 'transform', sourceUrl: url });

// The normal script block holds the pure helpers; it has no runtime imports.
const helperRuntime = strip(
  view.match(/<script lang="ts">([\s\S]*?)<\/script>/)[1],
  viewPath,
);
const helpers = await import(dataUrl(helperRuntime));

const item = (extra = {}) => ({
  id: '0193f6f0-aaaa-7bbb-8ccc-000011112222',
  version: 4,
  title: 'Dengue - Philippines',
  summary: 'WHO reports rising dengue cases.',
  titleZhDraft: '世卫组织通报菲律宾登革热病例上升',
  summaryZhDraft: '菲律宾近期登革热报告病例数呈上升趋势。',
  status: 'PENDING_REVIEW',
  translationStatus: 'AI_DRAFT',
  eventDate: '2026-12-17',
  source: { sourceCode: 'WHO_DON', sourceName: 'WHO Disease Outbreak News', trustLevel: 3 },
  failedStage: null,
  errorCode: null,
  ...extra,
});

function assertThrowsMessage(fn, fragment) {
  assert.throws(fn, (error) => {
    assert.ok(error instanceof Error);
    assert.match(error.message, fragment);
    return true;
  });
}

// ---- Pure payload builder -------------------------------------------------

test('buildTransitionPayload: 三动作成功载荷（PUBLISH 接受译稿 / 人工覆盖 / REJECT / ARCHIVE）', () => {
  const draft = item();
  const accepted = helpers.buildTransitionPayload('PUBLISH', draft, { acceptDraft: true });
  assert.deepEqual(accepted, {
    action: 'PUBLISH',
    expectedVersion: 4,
    reason: null,
    acceptDraft: true,
    overrides: { title: draft.titleZhDraft, summary: draft.summaryZhDraft },
  });

  const manual = helpers.buildTransitionPayload('PUBLISH', draft, {
    acceptDraft: false,
    title: '  人工标题  ',
    summary: '  人工摘要  ',
  });
  assert.deepEqual(manual, {
    action: 'PUBLISH',
    expectedVersion: 4,
    reason: null,
    acceptDraft: false,
    overrides: { title: '人工标题', summary: '人工摘要' },
  });
  // 人工覆盖必须与“接受完整 AI 译稿”可区分：acceptDraft 反映真实选择。
  assert.equal(manual.acceptDraft, false);
  assert.notDeepEqual(manual.overrides, {
    title: draft.titleZhDraft,
    summary: draft.summaryZhDraft,
  });

  // overrides.title/summary shorthand used by the focused harness.
  const shorthand = helpers.buildTransitionPayload('PUBLISH', draft, {
    overrides: { title: '简写标题', summary: '简写摘要' },
  });
  assert.deepEqual(shorthand.overrides, { title: '简写标题', summary: '简写摘要' });

  for (const action of ['REJECT', 'ARCHIVE']) {
    assert.deepEqual(
      helpers.buildTransitionPayload(action, draft, { reason: '  译稿与原文机构不符  ' }),
      {
        action,
        expectedVersion: 4,
        reason: '译稿与原文机构不符',
        acceptDraft: false,
        overrides: null,
      },
    );
  }
});

test('buildTransitionPayload: 失败拒绝（reason 边界 / 标题摘要超长 / 缺译稿 / REJECT overrides）', () => {
  const draft = item();
  // reason 2–200 字 (whitespace trimmed first)
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('REJECT', draft, { reason: '一' }),
    /2–200/,
  );
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('ARCHIVE', draft, { reason: '  ' }),
    /2–200/,
  );
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('REJECT', draft, { reason: 'x'.repeat(201) }),
    /2–200/,
  );
  assert.equal(
    helpers.buildTransitionPayload('REJECT', draft, { reason: 'x'.repeat(200) }).reason,
    'x'.repeat(200),
  );
  // title ≤ 300 / summary ≤ 1000
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('PUBLISH', draft, {
      title: '标'.repeat(301), summary: '摘要',
    }),
    /300/,
  );
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('PUBLISH', draft, {
      title: '标题', summary: '摘'.repeat(1001),
    }),
    /1000/,
  );
  assert.equal(
    helpers.buildTransitionPayload('PUBLISH', draft, {
      title: '标'.repeat(300), summary: '摘'.repeat(1000),
    }).overrides.title.length,
    300,
  );
  // PUBLISH 缺译稿且无人工稿
  const noDraft = item({ titleZhDraft: null, summaryZhDraft: null });
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('PUBLISH', noDraft, { acceptDraft: true }),
    /完整的中文标题与摘要/,
  );
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('PUBLISH', noDraft, { acceptDraft: false }),
    /发布必须填写/,
  );
  // REJECT 携带 overrides / 接受译稿均不得进入载荷
  const withOverrides = helpers.buildTransitionPayload('REJECT', draft, {
    reason: '原因充分',
    acceptDraft: true,
    overrides: { title: 'hack' },
  });
  assert.equal(withOverrides.acceptDraft, false);
  assert.equal(withOverrides.overrides, null);
  // 缺条目 / 坏版本 / 未知动作
  assertThrowsMessage(() => helpers.buildTransitionPayload('PUBLISH', null, {}), /条目缺失/);
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('PUBLISH', item({ version: -1 }), { acceptDraft: true }),
    /版本无效/,
  );
  assertThrowsMessage(
    () => helpers.buildTransitionPayload('DELETE', draft, {}),
    /未知审核动作/,
  );
});

test('日志纪律：视图与 apiClient 不记录凭据，不把理由/请求体写进日志', () => {
  const stripComments = (source) => source.replace(/\/\*[\s\S]*?\*\/|\/\/[^\n]*/g, ' ');
  for (const [name, source] of [['view', view], ['apiClient', apiSource]]) {
    const code = stripComments(source);
    assert.doesNotMatch(code, /\bconsole\.(log|info|debug|warn|error)\b/, `${name} must not log`);
    assert.doesNotMatch(code, /\b(logger|debugger)\b/, `${name} must not use a logger`);
    assert.doesNotMatch(code, /password\s*[:=]\s*['"][^'"]+['"]/, `${name} has no credential literal`);
  }
  assert.doesNotMatch(helperRuntime, /reason[\s\S]{0,80}console\./);
  // 理由只作为请求体数据存在，由 adminFetch 发送而不打印
  assert.match(view, /body:\s*JSON\.stringify\(payload\)/);
});

test('纯函数分类：409/403/400/401 与边界常量', () => {
  assert.equal(helpers.isConflict(409), true);
  assert.equal(helpers.isConflict(400), false);
  assert.equal(helpers.isForbidden(403), true);
  assert.equal(helpers.isBadRequest(400), true);
  assert.equal(helpers.isBadRequest(409), false);
  assert.equal(helpers.isAuthError(401), true);
  assert.deepEqual(
    [helpers.TITLE_MAX, helpers.SUMMARY_MAX, helpers.REASON_MIN, helpers.REASON_MAX],
    [300, 1000, 2, 200],
  );
});

// ---- View structure (static assertions) -----------------------------------

test('结构断言：审核面板、二次确认、403/409/400 分支文案、展开 aria 关联与焦点归还钩子', () => {
  const template = view.slice(0, view.indexOf('<script'));
  // Structural assertions inspect the authored source: TypeScript generics
  // such as adminFetch<AdminDynamicTransitionResponse> are erased by strip().
  const setup = view.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  // 面板与二次确认（禁止预勾：checkbox 显式 :checked=false 且初始 ref(false)）
  assert.match(template, /role="dialog"[\s\S]{0,160}aria-modal="true"/, 'review panel is a modal dialog');
  assert.match(template, /role="alertdialog"/, 'risky action uses a confirmation alertdialog');
  assert.match(template, /:checked="false"/, 'checkboxes are not pre-checked');
  assert.match(setup, /confirmChecked\.value\s*=\s*false/, 'confirmation resets unchecked');
  assert.match(template, /:disabled="!confirmChecked/, 'confirm action requires explicit authorization');
  assert.match(setup, /!confirmChecked\.value/, 'guard also enforced in script');
  // 审核动作枚举与既有条目复用
  assert.match(template, /option value="PUBLISH"/);
  assert.match(template, /option value="REJECT"/);
  assert.match(template, /option value="ARCHIVE"/);
  assert.match(setup, /transitionPath\(reviewItem\.value\.id\)/, 'uses step1 transition path helper');
  assert.match(setup, /adminFetch<AdminDynamicTransitionResponse>/, 'uses step1 adminFetch with contract response');
  assert.match(setup, /loadedItems\.value\.find/, 'reuses step2 loaded items');
  // 失败分支文案（本地状态不改）
  assert.match(setup, /版本冲突：[\s\S]{0,80}本地状态未改变/, '409 message');
  assert.match(setup, /无权限执行该审核动作/, '403 message');
  assert.match(setup, /请求无效（400）/, '400 message');
  assert.match(setup, /router\.replace\('\/login'\)/, '401 clears token and routes to login');
  // §5.6：核验重点与日期常显、原文/译文按需展开、aria 关联
  assert.match(template, /核验重点：/, 'review focus note always visible');
  assert.match(template, /原发日期：/, 'event date always visible');
  assert.match(template, /:aria-controls="`review-detail-\$\{item\.id\}`"/, 'disclosure aria-controls');
  assert.match(template, /:id="`review-detail-\$\{item\.id\}`"/, 'disclosure target id');
  // Esc 关闭并归还焦点
  assert.match(template, /@keydown\.esc="closePanel\(\)"/, 'panel handles Esc');
  assert.match(setup, /event\.key === 'Escape'/, 'global Esc hook');
  assert.match(setup, /lastFocused\.value[\s\S]{0,120}focus\(\)/, 'focus restored to opener');
});

test('类型安全：模板中 closePanel 均以显式调用绑定，不把 DOM 事件传入 boolean force 参数', () => {
  const template = view.slice(0, view.indexOf('<script'));
  // closePanel(force = false) 的第一个参数是 boolean；若直接把函数引用绑定到
  // 事件处理器，vue-tsc 会把 PointerEvent/KeyboardEvent 当作 force 传入而报
  // TS2345。所有模板绑定都必须是 `closePanel()` 显式调用，让 Vue 包装成
  // () => closePanel()，不转发事件。
  const bindings = [...template.matchAll(/(?:@[\w.]+)="(closePanel[^"]*)"/g)].map((m) => m[1]);
  assert.ok(bindings.length >= 3, 'all three closePanel template bindings are present');
  for (const binding of bindings) {
    assert.equal(binding, 'closePanel()', `binding must call closePanel() without forwarding the event: ${binding}`);
  }
  // 程序化的 force=true 成功路径仍然保留。
  const setup = view.match(/<script setup lang="ts">([\s\S]*?)<\/script>/)[1];
  assert.match(setup, /closePanel\(true\)/, 'successful transition still force-closes the panel');
});

// ---- Runtime harness: exercise the actual setup logic offline -------------

async function loadViewModule({ fetchImpl }) {
  const apiRuntime = strip(apiSource, apiPath);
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
    'export const useRouter = () => ({ replace: async (p) => { globalThis.__routes = (globalThis.__routes || []).concat(p); } });',
  );
  setupRuntime = setupRuntime
    .replace("from 'vue'", `from '${vueStub}'`)
    .replace("from 'vue-router'", `from '${routerStub}'`)
    .replace("from '../admin/apiClient'", `from '${dataUrl(apiRuntime)}'`);

  // Merge the pure helpers into the same module scope as the setup logic
  // (Vue SFC <script> and <script setup> share one scope at build time).
  const merged = helperRuntime.replace(/^\s*import[^;]+;/m, '') + '\n' + setupRuntime;
  const instrumented = merged
    .replace(/^(async )?function (confirmTransition|loadQueue)\b/gm, '$1function __orig_$2')
    + `
async function confirmTransition() { try { await __orig_confirmTransition(); } catch (e) { globalThis.__bgErrors = (globalThis.__bgErrors || []).concat(e); } }
async function loadQueue(reset) { try { await __orig_loadQueue(reset); } catch (e) { globalThis.__bgErrors = (globalThis.__bgErrors || []).concat(e); } }
export const __test = { loadedItems, reviewItemId, openPanel, requestTransition, confirmTransition, loadQueue,
  pendingAction, confirmChecked, panelError, selectedAction, reason, manualTitle, manualSummary,
  acceptDraft, closePanel, onPanelKeydown, transitionErrorMessage, applyTransitionResponse };
`;
  const prevFetch = globalThis.fetch;
  const prevStorage = globalThis.sessionStorage;
  const prevWindow = globalThis.window;
  globalThis.fetch = fetchImpl;
  globalThis.__routes = [];
  globalThis.__bgErrors = [];
  const store = new Map();
  Object.defineProperty(globalThis, 'sessionStorage', {
    value: { getItem: (k) => store.get(k) ?? null, setItem: (k, v) => store.set(k, String(v)), removeItem: (k) => store.delete(k) },
    configurable: true,
  });
  Object.defineProperty(globalThis, 'window', {
    value: { addEventListener: () => {}, removeEventListener: () => {}, scrollY: 0, scrollTo: () => {} },
    configurable: true,
  });
  const mod = await import(dataUrl(instrumented));
  return {
    t: mod.__test,
    store,
    restore() {
      globalThis.fetch = prevFetch;
      if (prevStorage === undefined) delete globalThis.sessionStorage;
      else Object.defineProperty(globalThis, 'sessionStorage', { value: prevStorage, configurable: true });
      if (prevWindow === undefined) delete globalThis.window;
      else Object.defineProperty(globalThis, 'window', { value: prevWindow, configurable: true });
    },
  };
}

function response(status, body) {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

async function successEnv(action, extraDraft = {}) {
  const calls = [];
  const env = await loadViewModule({
    fetchImpl: async (input, init) => {
      calls.push({ input, init });
      if (init?.method === 'POST') {
        const status = { PUBLISH: 'PUBLISHED', REJECT: 'REJECTED', ARCHIVE: 'ARCHIVED' }[action];
        return response(200, {
          id: '0193f6f0-aaaa-7bbb-8ccc-000011112222',
          status,
          translationStatus: action === 'PUBLISH' ? 'REVIEWED' : 'AI_DRAFT',
          version: 5,
          diseaseCode: 'DENGUE',
          regionCodes: ['PH'],
          eventType: 'OUTBREAK_ALERT',
          eventLevel: 'WATCH',
          publishedAt: null,
          reviewedBy: '0193f700-0000-7000-8000-000000000001',
          reviewedAt: '2026-12-17T10:35:00.000Z',
        });
      }
      return response(200, { items: [], nextCursor: null });
    },
  });
  const t = env.t;
  t.loadedItems.value = [
    item({ id: '0193f6f0-aaaa-7bbb-8ccc-000011112222', version: 4 }),
    item({ id: 'other', version: 1 }),
  ];
  t.openPanel('0193f6f0-aaaa-7bbb-8ccc-000011112222');
  t.selectedAction.value = action;
  if (action === 'PUBLISH') t.acceptDraft.value = true;
  else t.reason.value = '译稿机构与原文不符，需驳回核对';
  Object.assign(t, extraDraft);
  t.requestTransition();
  assert.equal(t.pendingAction.value, action, 'validation passed into confirmation');
  t.confirmChecked.value = true;
  await t.confirmTransition();
  return { env, calls };
}

test('成功：mock 200 后条目变 PUBLISHED/REJECTED/ARCHIVED 且 version+1，重拉队列', async () => {
  for (const [action, expected] of [
    ['PUBLISH', 'PUBLISHED'],
    ['REJECT', 'REJECTED'],
    ['ARCHIVE', 'ARCHIVED'],
  ]) {
    const { env, calls } = await successEnv(action);
    try {
      const changed = env.t.loadedItems.value.find(
        (x) => x.id === '0193f6f0-aaaa-7bbb-8ccc-000011112222',
      );
      assert.equal(changed.status, expected);
      assert.equal(changed.version, 5);
      assert.equal(changed.translationStatus, action === 'PUBLISH' ? 'REVIEWED' : 'AI_DRAFT');
      assert.equal(env.t.reviewItemId.value, null, 'panel closed after success');
      const transition = calls.find((c) => c.init?.method === 'POST');
      assert.equal(transition.input, '/admin/dynamics/0193f6f0-aaaa-7bbb-8ccc-000011112222/transitions');
      const payload = JSON.parse(transition.init.body);
      assert.equal(payload.expectedVersion, 4);
      assert.equal(payload.action, action);
      assert.equal(calls.some((c) => c.input?.includes('/review-queue')), true, 'queue refetched');
      assert.deepEqual(globalThis.__bgErrors, []);
    } finally {
      env.restore();
    }
  }
});

test('失败：409 不本地改状态、403/400 分类提示、401 清 token 跳登录', async () => {
  for (const status of [409, 403, 400, 401]) {
    const calls = [];
    const env = await loadViewModule({
      fetchImpl: async (input, init) => {
        calls.push({ input, init });
        if (init?.method === 'POST') {
          return response(
            status,
            status === 401
              ? { code: 'UNAUTHORIZED', message: '登录已过期', details: [], requestId: 'a'.repeat(32), retryable: false }
              : { code: 'CONFLICT', message: '版本冲突，请刷新', details: [], requestId: 'b'.repeat(32), retryable: false },
          );
        }
        return response(200, { items: [], nextCursor: null });
      },
    });
    try {
      const t = env.t;
      t.loadedItems.value = [item({ version: 4 })];
      t.openPanel(item().id);
      t.selectedAction.value = 'REJECT';
      t.reason.value = '译稿机构与原文不符，需驳回核对';
      t.requestTransition();
      t.confirmChecked.value = true;
      await t.confirmTransition();
      if (status === 409) {
        assert.equal(t.loadedItems.value[0].status, 'PENDING_REVIEW', '409 keeps local state');
        assert.equal(t.loadedItems.value[0].version, 4);
        assert.match(t.panelError.value, /版本冲突/);
      } else if (status === 403) {
        assert.match(t.panelError.value, /无权限执行该审核动作/);
      } else if (status === 400) {
        assert.match(t.panelError.value, /请求无效（400）/);
      } else if (status === 401) {
        assert.deepEqual(globalThis.__routes, ['/login']);
        assert.equal(env.store.has('adminAccessToken'), false, '401 clears token');
      }
    } finally {
      env.restore();
    }
  }
});

test('安全：取消二次确认不提交；Esc 关闭面板并归还焦点', async () => {
  const env = await loadViewModule({
    fetchImpl: async () => response(200, { items: [], nextCursor: null }),
  });
  try {
    const t = env.t;
    const opener = { focus() { this.focused = true; } };
    t.loadedItems.value = [item()];
    t.openPanel(item().id, { currentTarget: opener });
    t.selectedAction.value = 'REJECT';
    t.reason.value = '原因充分';
    t.requestTransition();
    assert.equal(t.pendingAction.value, 'REJECT');
    t.confirmChecked.value = false;
    await t.confirmTransition();
    assert.equal(t.pendingAction.value, 'REJECT', 'unchecked confirmation never submits');
    // Esc closes the panel (global keydown handler) and returns focus.
    t.onPanelKeydown({ key: 'Escape', preventDefault() {} });
    await Promise.resolve();
    assert.equal(t.reviewItemId.value, null);
    assert.equal(opener.focused, true, 'focus returned to opener');
  } finally {
    env.restore();
  }
});
