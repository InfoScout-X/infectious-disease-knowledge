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
const sourceRunsViewPath = path.join(srcDir, 'views', 'SourceRunsView.vue');
const dynamicsViewPath = path.join(srcDir, 'views', 'DynamicsReviewView.vue');
const loginViewPath = path.join(srcDir, 'views', 'AdminLoginView.vue');
const apiClientPath = path.join(srcDir, 'admin', 'apiClient.ts');
const knowledgeClientPath = path.join(srcDir, 'admin', 'knowledgeClient.ts');
const sourceClientPath = path.join(srcDir, 'admin', 'sourceClient.ts');

const read = (p) => readFileSync(p, 'utf8');
const strip = (src, url) => stripTypeScriptTypes(src, { mode: 'transform', sourceUrl: url });
const dataUrl = (src) => `data:text/javascript;base64,${Buffer.from(src).toString('base64')}`;

// Comments are stripped so commented-out code cannot satisfy static assertions.
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
const stripComments = (s) => s.replace(STRING_OR_COMMENT, (m, str) => str ?? ' ');

const homeView = read(homeViewPath);
const routerSource = read(routerPath);
const listView = read(listViewPath);
const editorView = read(editorViewPath);
const sourceRunsView = read(sourceRunsViewPath);

function resolveLocalImport(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [base, `${base}.ts`, `${base}.vue`, `${base}.js`, path.join(base, 'index.ts'), path.join(base, 'index.vue')];
  return candidates.find((c) => existsSync(c) && statSync(c).isFile()) ?? null;
}

function listFiles(dir) {
  return readdirSync(dir, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => path.join(f.parentPath ?? f.path, f.name));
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

function homeLinks() {
  const template = homeView.slice(0, homeView.indexOf('<script'));
  return [...template.matchAll(/<RouterLink\b[^>]*\bto="([^"]+)"[^>]*>([\s\S]*?)<\/RouterLink>/g)]
    .map((m) => ({ to: m[1], label: m[2].trim() }));
}

// ---- Home: three operation-workbench entries all point to registered routes -

test('首页三入口并列形成运营工作台：动态审核 / 知识审核 / 手动采集均指向已注册路由', () => {
  const { blocks } = routeBlocks();
  const links = homeLinks();

  assert.equal(links.length, 3, '首页必须恰好有三个 RouterLink 入口');
  for (const target of ['/dynamics/review', '/knowledge', '/sources/runs']) {
    const link = links.find((l) => l.to === target);
    assert.ok(link, `首页必须包含指向 ${target} 的 RouterLink 入口`);
    assert.ok(link.label.length > 0, `${target} 入口必须有可见文案`);
    const route = blocks.find((r) => r.path === link.to);
    assert.ok(route, `首页入口目标 ${link.to} 必须是已注册路由`);
  }

  // 动态审核（步骤 2 复用）、知识审核（步骤 1 复用）、手动采集（步骤 3）三者并列。
  assert.ok(links.some((l) => l.to === '/dynamics/review' && /动态/.test(l.label)), '“待审动态”入口');
  assert.ok(links.some((l) => l.to === '/knowledge' && /审核/.test(l.label)), '“进入审核”知识入口');
  assert.ok(links.some((l) => l.to === '/sources/runs' && /采集/.test(l.label)), '“手动采集”入口');

  assert.match(homeView, /import\s*\{[^}]*\bRouterLink\b[^}]*\}\s*from\s*['"]vue-router['"]/, 'RouterLink 必须来自 vue-router');
  assert.match(homeView, /import\s*\{[^}]*\buseRouter\b[^}]*\}\s*from\s*['"]vue-router['"]/, '首页保留 useRouter 失败跳转');
});

test('首页三入口去重且未改变现有权限/范围：仅展示路由，不含授权控件与接口路径', () => {
  const links = homeLinks().map((l) => l.to);
  assert.equal(new Set(links).size, links.length, '三个入口目标不得重复');
  const code = stripComments(homeView);
  assert.doesNotMatch(code, /checkbox|v-model=/, '工作台入口不得引入授权/范围控件');
  assert.doesNotMatch(code, /\/admin\/(dynamics|sources|knowledge)/, '入口不得硬编码接口路径');
  // 计数区保持不变，入口汇总不伪造数量。
  assert.match(homeView.slice(0, homeView.indexOf('<script')), /\{\{\s*queueCount\s*\}\}/, '保留待审计数绑定');
});

// ---- Route table: all entry targets resolvable and unique -------------------

test('路由表路径与名称唯一，三个入口目标及既有路由组件均可解析', () => {
  const { source, blocks } = routeBlocks();
  const paths = blocks.map((r) => r.path);
  const names = blocks.map((r) => r.block.match(/\bname\s*:\s*(['"])(.*?)\1/)).filter(Boolean).map((m) => m[2]);
  assert.equal(new Set(paths).size, paths.length, 'route paths must be unique');
  assert.equal(new Set(names).size, names.length, 'route names must be unique');
  for (const p of ['/', '/dynamics/review', '/knowledge', '/knowledge/:articleId/versions/:version', '/sources/runs', '/login', '/:pathMatch(.*)*']) {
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

// ---- Step-1 / step-2 client reuse -------------------------------------------

test('步骤 1 知识客户端被首页知识审核链路复用，步骤 2 采集客户端被采集页复用', () => {
  // 首页知识审核入口的目标视图（列表/编辑器）消费步骤 1 客户端包装器。
  const listSetup = listView.slice(listView.indexOf('<script setup'));
  const editorSetup = editorView.slice(editorView.indexOf('<script setup'));
  assert.match(listSetup, /import\s*\{[^}]*\blistKnowledgeArticles\b[^}]*\}\s*from\s*['"]\.\.\/admin\/knowledgeClient['"]/, '列表视图复用步骤 1 客户端');
  assert.match(editorSetup, /from\s*['"]\.\.\/admin\/knowledgeClient['"]/, '编辑器复用步骤 1 客户端');
  assert.equal(resolveLocalImport(listViewPath, '../admin/knowledgeClient'), knowledgeClientPath);
  assert.equal(resolveLocalImport(editorViewPath, '../admin/knowledgeClient'), knowledgeClientPath);

  // 采集页复用步骤 2 客户端 triggerSourceRun / sourceRunPath / normalizeIdempotencyKey / runStatusLabel。
  const sourceSetup = sourceRunsView.slice(sourceRunsView.indexOf('<script setup'));
  for (const wrapper of ['triggerSourceRun', 'sourceRunPath', 'normalizeIdempotencyKey', 'runStatusLabel']) {
    assert.match(sourceSetup, new RegExp(`\\b${wrapper}\\b`), `采集页必须复用步骤 2 ${wrapper}`);
  }
  assert.match(sourceSetup, /from\s*['"]\.\.\/admin\/sourceClient['"]/, '采集页从步骤 2 客户端导入');
  assert.equal(resolveLocalImport(sourceRunsViewPath, '../admin/sourceClient'), sourceClientPath);
  assert.doesNotMatch(sourceRunsView, /export function triggerSourceRun|export function sourceRunPath/, '采集页不得重实现步骤 2 包装器');
});

test('步骤 1/2 客户端均复用共享 adminFetch，不重实现传输层', () => {
  for (const [name, file] of [['knowledgeClient', knowledgeClientPath], ['sourceClient', sourceClientPath]]) {
    const code = stripComments(read(file));
    assert.match(code, /import\s*\{[^}]*\badminFetch\b[^}]*\}\s*from\s*['"]\.\/apiClient['"]/, `${name} 复用 apiClient 的 adminFetch`);
    assert.match(code, /import\s*\{[^}]*\bAdminApiError\b[^}]*\}\s*from\s*['"]\.\/apiClient['"]/, `${name} 复用 apiClient 的 AdminApiError`);
    assert.doesNotMatch(code, /\bfetch\s*\(/, `${name} 不得直接调用 fetch`);
    assert.doesNotMatch(code, /class\s+AdminApiError|export\s+async\s+function\s+adminFetch/, `${name} 不得重定义传输层`);
  }
  assert.equal(resolveLocalImport(knowledgeClientPath, './apiClient'), apiClientPath);
  assert.equal(resolveLocalImport(sourceClientPath, './apiClient'), apiClientPath);
});

// ---- Single shared transport & no direct apiClient import from views --------

test('全局仅一份 adminFetch/AdminApiError 定义，且唯一定义位于 apiClient.ts', () => {
  const files = listFiles(srcDir);
  const apiClients = files.filter((f) => path.basename(f) === 'apiClient.ts');
  assert.deepEqual(apiClients, [apiClientPath], '只允许存在一个共享 apiClient 模块');
  const definitions = files
    .filter((f) => f.endsWith('.ts') || f.endsWith('.vue'))
    .filter((f) => /export\s+async\s+function\s+adminFetch\b|export\s+class\s+AdminApiError\b/.test(stripComments(read(f))));
  assert.deepEqual(definitions, [apiClientPath], 'adminFetch/AdminApiError 只能在 apiClient.ts 定义');
});

test('apiClient 未被功能视图直接导入：采集页经步骤 2 客户端、知识视图经步骤 1 客户端复用传输层', () => {
  // 采集页与知识列表/编辑器为步骤 1/2 客户端之上的功能视图，不得绕过客户端
  // 直接导入 apiClient 或重实现传输层。
  for (const [name, file] of [['采集页', sourceRunsViewPath], ['知识列表', listViewPath], ['知识编辑器', editorViewPath]]) {
    const code = stripComments(read(file));
    assert.doesNotMatch(code, /\bfrom\s*['"][^'"]*apiClient['"]/, `${name}视图不得直接导入 apiClient`);
    assert.doesNotMatch(code, /\badminFetch\b|class AdminApiError/, `${name}视图不得直接使用/重实现传输层`);
  }
  // 拥有队列/鉴权职责的视图直接使用共享 apiClient，不新增第二份传输层。
  for (const file of [homeViewPath, dynamicsViewPath, loginViewPath]) {
    const specifiers = [...stripComments(read(file)).matchAll(/\bfrom\s+(['"])(\.[^'"]+)\1/g)].map((m) => m[2]);
    assert.ok(specifiers.some((s) => resolveLocalImport(file, s) === apiClientPath), `${path.basename(file)} 必须使用共享 apiClient`);
  }
});

// ---- Source-wide credential-logging discipline -----------------------------

test('全部源码无凭据日志与硬编码凭据', () => {
  const files = listFiles(srcDir).filter((f) => f.endsWith('.ts') || f.endsWith('.vue'));
  assert.ok(files.length > 0, 'src must not be empty');
  for (const file of files) {
    const code = stripComments(read(file));
    assert.doesNotMatch(code, /\bconsole\.(log|info|debug|warn|error)\b|\bdebugger\b|\blogger\b/, `${path.basename(file)} 不得记录日志`);
    assert.doesNotMatch(code, /(password|secret|token)\s*[:=]\s*['"][^'"]+['"]/, `${path.basename(file)} 不得硬编码凭据`);
  }
});

test('全部源码脚本块可解析，视图本地导入均可解析', () => {
  const files = listFiles(srcDir);
  for (const file of files) {
    const source = read(file);
    if (file.endsWith('.vue')) {
      assert.ok(source.includes('<template>'), `${path.basename(file)} must have a template`);
      for (const match of source.matchAll(/<script\b[^>]*>([\s\S]*?)<\/script>/g)) {
        assert.doesNotThrow(() => strip(match[1], file), `${path.basename(file)} script block must parse`);
      }
    } else if (file.endsWith('.ts') && !file.endsWith('.d.ts')) {
      assert.doesNotThrow(() => strip(source, file), `${path.basename(file)} must parse`);
    }
  }
  for (const file of [homeViewPath, listViewPath, editorViewPath, sourceRunsViewPath, knowledgeClientPath, sourceClientPath, apiClientPath]) {
    const source = stripComments(read(file));
    for (const specifier of [...source.matchAll(/\bfrom\s+(['"])(\.[^'"]+)\1/g)].map((m) => m[2])) {
      assert.ok(resolveLocalImport(file, specifier), `${path.basename(file)} import '${specifier}' must resolve`);
    }
  }
});

// ---- Runtime summary: step-1 & step-2 wrappers share the one adminFetch -----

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

const knowledgeRuntime = strip(read(knowledgeClientPath), knowledgeClientPath).replace("from './apiClient'", `from '${apiStub}'`);
const sourceRuntime = strip(read(sourceClientPath), sourceClientPath).replace("from './apiClient'", `from '${apiStub}'`);
const knowledgeApi = await import(dataUrl(knowledgeRuntime));
const sourceApi = await import(dataUrl(sourceRuntime));
const stub = await import(apiStub);

test('汇总运行时：步骤 1 与步骤 2 包装器共用同一 adminFetch 与各自构造器', async () => {
  const ID = '0193f6b0-1111-7222-8333-444455556666';
  const KEY = 'abcdefghijklmnop';
  stub.__calls.length = 0;

  await knowledgeApi.listKnowledgeArticles({ diseaseCode: 'DENGUE', limit: 20 });
  await sourceApi.triggerSourceRun('src-1', KEY);

  assert.equal(stub.__calls.length, 2, '两个步骤的包装器都必须经由同一 adminFetch');
  assert.equal(stub.__calls[0].input, knowledgeApi.articleListPath('DENGUE', undefined, undefined, 20), '步骤 1 路径来自 articleListPath');
  assert.equal(stub.__calls[1].input, sourceApi.sourceRunPath('src-1'), '步骤 2 路径来自 sourceRunPath');
  assert.equal(new Headers(stub.__calls[1].init.headers).get('Idempotency-Key'), KEY, '步骤 2 幂等键来自步骤 2 客户端');
  assert.equal(knowledgeApi.AdminApiError, sourceApi.AdminApiError, '两步骤共用同一 AdminApiError 定义');
  assert.equal(knowledgeApi.AdminApiError, stub.AdminApiError, 'AdminApiError 来自共享 apiClient');
});
