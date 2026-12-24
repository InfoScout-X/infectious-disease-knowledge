import assert from 'node:assert/strict';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { stripTypeScriptTypes } from 'node:module';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const routerPath = path.join(srcDir, 'router', 'index.ts');
const homeViewPath = path.join(srcDir, 'views', 'AdminHomeView.vue');
const listViewPath = path.join(srcDir, 'views', 'KnowledgeArticlesView.vue');
const editorViewPath = path.join(srcDir, 'views', 'KnowledgeVersionView.vue');
const knowledgeClientPath = path.join(srcDir, 'admin', 'knowledgeClient.ts');
const apiClientPath = path.join(srcDir, 'admin', 'apiClient.ts');

const read = (p) => readFileSync(p, 'utf8');
const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;

// Comments are stripped so commented-out code cannot satisfy static assertions.
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const stripComments = (s) => s.replace(STRING_OR_COMMENT, (m, str) => str ?? ' ');

const homeView = read(homeViewPath);
const listView = read(listViewPath);
const editorView = read(editorViewPath);
const routerSource = read(routerPath);
const clientSource = read(knowledgeClientPath);
const apiSource = read(apiClientPath);

function resolveLocalImport(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.ts`, `${base}.vue`, `${base}.js`, path.join(base, 'index.ts'), path.join(base, 'index.vue')];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

function routeBlocks() {
  const source = stripComments(routerSource);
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

function listFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.join(f.parentPath ?? f.path, f.name));
}

// ---- Home entry -> registered /knowledge route -----------------------------

test('首页入口：进入审核 RouterLink 指向已注册的 /knowledge 路由并保留待审动态计数', () => {
  const template = homeView.slice(0, homeView.indexOf('<script'));
  const { blocks } = routeBlocks();

  const target = template.match(/<RouterLink\b[^>]*\bto="([^"]+)"/);
  assert.ok(target, '首页必须用 RouterLink 暴露真实路由入口');
  assert.equal(target[1], '/knowledge', '进入审核必须指向 /knowledge');
  const route = blocks.find((r) => r.path === target[1]);
  assert.ok(route, '首页入口目标必须是已注册路由');
  assert.match(route.block, /\bname\s*:\s*['"]admin-knowledge['"]/, '目标路由必须为 admin-knowledge');
  assert.match(template, /<RouterLink\b[^>]*>进入审核<\/RouterLink>/, '进入审核必须是可点击路由入口');
  assert.doesNotMatch(template, /<button[^>]*>进入审核<\/button>/, '不得保留无行为的进入审核按钮');
  assert.match(homeView, /import\s*\{[^}]*\bRouterLink\b[^}]*\}\s*from\s*['"]vue-router['"]/, 'RouterLink 必须来自 vue-router');
  // Pending-review dynamic counter stays visible.
  assert.match(template, /\{\{\s*queueCount\s*\}\}/, '必须保留待审动态计数绑定');
  assert.match(template, /条待审/, '必须保留待审动态计数文案');
});

// ---- Route table uniqueness & resolvable components ------------------------

test('路由表路径与名称唯一，且每个路由组件与本地导入均可解析', () => {
  const { source, blocks } = routeBlocks();
  const paths = blocks.map((r) => r.path);
  const names = blocks.map((r) => r.block.match(/\bname\s*:\s*(['"])(.*?)\1/)).filter(Boolean).map((m) => m[2]);
  assert.equal(new Set(paths).size, paths.length, 'route paths must be unique');
  assert.equal(new Set(names).size, names.length, 'route names must be unique');
  for (const p of ['/', '/dynamics/review', '/knowledge', '/knowledge/:articleId/versions/:version', '/login', '/:pathMatch(.*)*']) {
    assert.ok(blocks.some((r) => r.path === p), `route '${p}' must remain registered`);
  }
  for (const route of blocks) {
    if (!/\bcomponent\s*:/.test(route.block)) continue;
    const lazy = route.block.match(/\bcomponent\s*:\s*\(\s*\)\s*=>\s*import\s*\(\s*(['"])([^'"]+)\1\s*\)/);
    let resolved = null;
    if (lazy) {
      resolved = resolveLocalImport(routerPath, lazy[2]);
    } else {
      const identifier = route.block.match(/\bcomponent\s*:\s*([A-Za-z_$][\w$]*)/);
      assert.ok(identifier, `route '${route.path}' must reference a component identifier`);
      const importMatch = source.match(new RegExp(`import\\s+${identifier[1]}\\s+from\\s+['"]([^'"]+)['"]`));
      assert.ok(importMatch, `component '${identifier[1]}' must be imported`);
      resolved = resolveLocalImport(routerPath, importMatch[1]);
    }
    assert.ok(resolved && existsSync(resolved), `route '${route.path}' component file must exist`);
    assert.ok(resolved.endsWith('.vue'), `route '${route.path}' component must be a .vue file`);
  }
  for (const specifier of [...source.matchAll(/\bfrom\s+(['"])(\.[^'"]+)\1/g)].map((m) => m[2])) {
    assert.ok(resolveLocalImport(routerPath, specifier), `router local import '${specifier}' must resolve`);
  }
});

test('全部组件与源码文件可解析，视图本地导入全部存在', () => {
  const files = listFiles(srcDir);
  assert.ok(files.length > 0, 'src must not be empty');
  for (const file of files) {
    if (file.endsWith('.vue')) {
      const source = read(file);
      assert.ok(source.includes('<template>'), `${path.basename(file)} must have a template`);
      for (const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
        assert.doesNotThrow(() => strip(match[1], file), `${path.basename(file)} script block must parse`);
      }
    } else if (file.endsWith('.ts') && !file.endsWith('.d.ts')) {
      assert.doesNotThrow(() => strip(read(file), file), `${path.basename(file)} must parse`);
    }
  }
  for (const file of [homeViewPath, listViewPath, editorViewPath, knowledgeClientPath, apiClientPath]) {
    const source = stripComments(read(file));
    for (const specifier of [...source.matchAll(/\bfrom\s+(['"])(\.[^'"]+)\1/g)].map((m) => m[2])) {
      assert.ok(resolveLocalImport(file, specifier), `${path.basename(file)} import '${specifier}' must resolve`);
    }
  }
});

// ---- Step-1 reuse: list path builder & editor payload builders -------------

test('列表视图消费步骤 1 路径构造器（listKnowledgeArticles -> articleListPath）', () => {
  const setup = listView.slice(listView.indexOf('<script setup'));
  assert.match(setup, /import\s*\{[^}]*\blistKnowledgeArticles\b[^}]*\}\s*from\s*['"]\.\.\/admin\/knowledgeClient['"]/, '列表视图必须从步骤 1 客户端导入包装器');
  assert.equal(resolveLocalImport(listViewPath, '../admin/knowledgeClient'), knowledgeClientPath);
  assert.match(setup, /listKnowledgeArticles\(\{/, '列表视图必须调用步骤 1 包装器');
  const code = stripComments(listView);
  assert.doesNotMatch(code, /\/admin\/knowledge\/articles/, '列表视图不得自行拼装接口路径');
  assert.doesNotMatch(code, /\badminFetch\b|class AdminApiError/, '列表视图不得重实现传输/错误');
  assert.match(clientSource, /export function articleListPath\(/, '客户端暴露 articleListPath');
  assert.match(clientSource, /adminFetch<AdminKnowledgeArticleListResponse>\([\s\S]{0,120}articleListPath\(/, '列表包装器使用 articleListPath 构造路径');
});

test('编辑器消费步骤 1 载荷构造器与路径构造器', () => {
  const setup = editorView.slice(editorView.indexOf('<script setup'));
  for (const wrapper of ['getArticleVersion', 'saveArticleDraft', 'transitionArticleVersion']) {
    assert.match(setup, new RegExp(`\\b${wrapper}\\(`), `编辑器必须使用步骤 1 包装器 ${wrapper}`);
  }
  assert.match(setup, /buildUpdateDraftPayload\(/, 'PUT 载荷必须来自步骤 1 构造器');
  assert.match(setup, /buildTransitionPayload\(/, 'POST 载荷必须来自步骤 1 构造器');
  assert.doesNotMatch(editorView, /export function buildUpdateDraftPayload|export function buildTransitionPayload/, '不得重实现步骤 1 载荷构造器');
  const code = stripComments(editorView);
  assert.doesNotMatch(code, /\badminFetch\b|class AdminApiError/, '编辑器不得重实现传输/错误');
  assert.doesNotMatch(code, /\/admin\/knowledge\/articles/, '编辑器不得硬编码接口路径');
  assert.match(clientSource, /export function versionPath\(/, '客户端暴露 versionPath');
  assert.match(clientSource, /export function versionTransitionPath\(/, '客户端暴露 versionTransitionPath');
  assert.match(clientSource, /adminFetch<AdminKnowledgeVersionDetail>\(versionPath\(/, '详情/保存包装器使用 versionPath + adminFetch');
  assert.match(clientSource, /adminFetch<AdminKnowledgeTransitionResponse>\(versionTransitionPath\(/, '流转包装器使用 versionTransitionPath + adminFetch');
});

// ---- Shared adminFetch, no duplicate transport, no credential logging ------

test('列表与编辑器共用同一 adminFetch，且不存在重复 apiClient 模块', () => {
  const files = listFiles(srcDir);
  const apiClients = files.filter((f) => path.basename(f) === 'apiClient.ts');
  assert.deepEqual(apiClients, [apiClientPath], '只允许存在一个共享 apiClient 模块');
  const definitions = files
    .filter((f) => f.endsWith('.ts') || f.endsWith('.vue'))
    .filter((f) => /export\s+async\s+function\s+adminFetch\b|export\s+class\s+AdminApiError\b/.test(stripComments(read(f))));
  assert.deepEqual(definitions, [apiClientPath], 'adminFetch/AdminApiError 只能在 apiClient.ts 定义');

  for (const [name, source] of [['list', listView], ['editor', editorView]]) {
    const code = stripComments(source);
    assert.doesNotMatch(code, /\bfrom\s+['"][^'"]*apiClient['"]/, `${name} 视图不得直接导入 apiClient`);
    assert.doesNotMatch(code, /\badminFetch\b/, `${name} 视图不得直接调用 adminFetch`);
  }
  assert.equal(resolveLocalImport(knowledgeClientPath, './apiClient'), apiClientPath);
  assert.match(stripComments(clientSource), /import\s*\{[^}]*\badminFetch\b[^}]*\}\s*from\s*['"]\.\/apiClient['"]/, '知识客户端复用共享 adminFetch');
  for (const file of [path.join(srcDir, 'views', 'DynamicsReviewView.vue'), path.join(srcDir, 'views', 'AdminLoginView.vue')]) {
    const specifiers = [...stripComments(read(file)).matchAll(/\bfrom\s+(['"])(\.[^'"]+)\1/g)].map((m) => m[2]);
    assert.ok(specifiers.some((s) => resolveLocalImport(file, s) === apiClientPath), `${path.basename(file)} 必须使用共享 apiClient`);
  }
});

test('全部源码未重引入凭据日志或硬编码凭据', () => {
  const files = listFiles(srcDir).filter((f) => f.endsWith('.ts') || f.endsWith('.vue'));
  for (const file of files) {
    const code = stripComments(read(file));
    assert.doesNotMatch(code, /\bconsole\.(log|info|debug|warn|error)\b|\bdebugger\b|\blogger\b/, `${path.basename(file)} 不得记录日志`);
    assert.doesNotMatch(code, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, `${path.basename(file)} 不得硬编码凭据`);
  }
});

// ---- Runtime summary: wrappers share the one adminFetch --------------------

const apiStub = dataUrl([
  'export class AdminApiError extends Error {',
  '  constructor(status, envelope) { super(envelope.message); this.status = status; this.code = envelope.code || ""; }',
  '}',
  'export const __calls = [];',
  'export async function adminFetch(input, init) {',
  '  __calls.push({ input, init });',
  '  return {};',
  '}',
].join('\n'));
const clientRuntime = strip(clientSource, knowledgeClientPath).replace("from './apiClient'", `from '${apiStub}'`);
const api = await import(dataUrl(clientRuntime));
const stub = await import(apiStub);

test('汇总运行时：列表/编辑器包装器共用同一 adminFetch 与步骤 1 构造器', async () => {
  const ID = '0193f6b0-1111-7222-8333-444455556666';
  const detail = { lockVersion: 7 };
  const draft = {
    title: '登革热科普',
    summary: '摘要',
    content: { schemaVersion: 1, sections: [], timeline: [] },
    changeNote: '说明',
  };
  const transition = { action: 'SUBMIT_REVIEW', lockVersion: 7, note: null };
  stub.__calls.length = 0;

  await api.listKnowledgeArticles({ diseaseCode: 'DENGUE', state: 'IN_REVIEW', limit: 20 });
  await api.getArticleVersion(ID, 3);
  await api.saveArticleDraft(ID, 3, api.buildUpdateDraftPayload(detail, draft));
  await api.transitionArticleVersion(ID, 3, api.buildTransitionPayload(transition));

  assert.equal(stub.__calls.length, 4, '全部包装器都必须经由同一 adminFetch');
  assert.equal(stub.__calls[0].input, api.articleListPath('DENGUE', 'IN_REVIEW', undefined, 20), '列表路径来自 articleListPath');
  assert.equal(stub.__calls[1].input, api.versionPath(ID, 3), '详情路径来自 versionPath');
  assert.equal(stub.__calls[2].input, api.versionPath(ID, 3), '保存路径来自 versionPath');
  assert.equal(stub.__calls[2].init.method, 'PUT');
  assert.equal(stub.__calls[3].input, api.versionTransitionPath(ID, 3), '流转路径来自 versionTransitionPath');
  assert.equal(stub.__calls[3].init.method, 'POST');
});
