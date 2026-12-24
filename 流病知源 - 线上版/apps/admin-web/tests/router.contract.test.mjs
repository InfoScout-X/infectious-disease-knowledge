import assert from 'node:assert/strict';
import { existsSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';

const appDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const srcDir = path.join(appDir, 'src');
const mainPath = path.join(srcDir, 'main.ts');
const routerPath = path.join(srcDir, 'router', 'index.ts');

function resolveLocalImport(fromFile, specifier) {
  if (!specifier.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), specifier);
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.vue`,
    `${base}.js`,
    path.join(base, 'index.ts'),
    path.join(base, 'index.vue'),
    path.join(base, 'index.js'),
  ];
  return candidates.find((candidate) => existsSync(candidate) && statSync(candidate).isFile()) ?? null;
}

// Strip JS/TS comments while keeping string literals intact so commented-out
// code cannot satisfy the static contract assertions below.
const STRING_OR_COMMENT = /("(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|`(?:\\.|[^`\\])*`)|\/\/[^\n]*|\/\*[\s\S]*?\*\//g;
function stripComments(source) {
  return source.replace(STRING_OR_COMMENT, (match, stringLiteral) => stringLiteral ?? ' ');
}

function readRouterSource() {
  assert.ok(existsSync(routerPath), 'src/router/index.ts must exist');
  return stripComments(readFileSync(routerPath, 'utf8'));
}

// Extract every route record object literal that contains a `path` field.
function findRouteBlocks(source) {
  const blocks = [];
  for (const match of source.matchAll(/\bpath\s*:\s*(['"])(.*?)\1/g)) {
    const start = source.lastIndexOf('{', match.index);
    if (start < 0) continue;
    let depth = 0;
    let end = -1;
    for (let i = start; i < source.length; i += 1) {
      if (source[i] === '{') depth += 1;
      else if (source[i] === '}') {
        depth -= 1;
        if (depth === 0) {
          end = i;
          break;
        }
      }
    }
    if (end > start) {
      blocks.push({ path: match[2], block: source.slice(start, end + 1) });
    }
  }
  return blocks;
}

function resolveRouteComponent(source, routeBlock) {
  const lazy = routeBlock.match(/\bcomponent\s*:\s*\(\s*\)\s*=>\s*import\s*\(\s*(['"])([^'"]+)\1\s*\)/);
  if (lazy) return resolveLocalImport(routerPath, lazy[2]);
  const identifier = routeBlock.match(/\bcomponent\s*:\s*([A-Za-z_$][\w$]*)/);
  if (!identifier) return null;
  const localName = identifier[1];
  const importMatch = source.match(
    new RegExp(`import\\s+${localName}\\s+from\\s+['"]([^'"]+)['"]`),
  );
  return importMatch ? resolveLocalImport(routerPath, importMatch[1]) : null;
}

test('src/main.ts keeps the WeUI CSS import, imports ./router, and registers it', () => {
  assert.ok(existsSync(mainPath), 'src/main.ts must exist');
  const main = stripComments(readFileSync(mainPath, 'utf8'));
  assert.match(
    main,
    /^[ \t]*import[ \t]+['"]weui\/dist\/style\/weui\.min\.css['"][ \t]*;?[ \t]*$/m,
    'main.ts must keep the WeUI CSS import',
  );
  assert.match(
    main,
    /^[ \t]*import[ \t]+router[ \t]+from[ \t]+['"]\.\/router['"][ \t]*;?[ \t]*$/m,
    'main.ts must default-import the router',
  );
  assert.match(
    main,
    /^[ \t]*app\.use[ \t]*\([ \t]*router[ \t]*\)[ \t]*;?[ \t]*$/m,
    'main.ts must call app.use(router)',
  );
  assert.equal(
    resolveLocalImport(mainPath, './router'),
    routerPath,
    "main.ts './router' must resolve to src/router/index.ts",
  );
});

test('src/router/index.ts default-exports a router with the /admin/ history base', () => {
  const source = readRouterSource();
  assert.match(source, /import\s*\{[^}]*\bcreateRouter\b[^}]*\}\s*from\s*['"]vue-router['"]/, 'router must import createRouter');
  assert.match(source, /import\s*\{[^}]*\bcreateWebHistory\b[^}]*\}\s*from\s*['"]vue-router['"]/, 'router must import createWebHistory');
  assert.match(source, /createRouter\s*\(\s*\{/, 'router must call createRouter({...})');
  assert.match(source, /createWebHistory\s*\(\s*['"]\/admin\/['"]\s*\)/, "history base must match vite base '/admin/'");
  assert.match(source, /export\s+default\s+router\b/, 'router module must default-export the router');
});

test("route table registers '/' (admin-home) and the '/:pathMatch(.*)*' catch-all redirect", () => {
  const source = readRouterSource();
  const blocks = findRouteBlocks(source);

  const home = blocks.find((route) => route.path === '/');
  assert.ok(home, "router must register the '/' route");
  assert.match(home.block, /\bname\s*:\s*['"]admin-home['"]/, "'/' route must be named admin-home");
  const homeComponent = resolveRouteComponent(source, home.block);
  assert.ok(homeComponent, "'/' route component must resolve to an existing file");
  assert.ok(homeComponent.endsWith('.vue'), "'/' route component must be a .vue view");

  const catchAll = blocks.find((route) => route.path === '/:pathMatch(.*)*');
  assert.ok(catchAll, "router must register the '/:pathMatch(.*)*' catch-all route");
  assert.match(catchAll.block, /\bredirect\s*:\s*['"]\/['"]/, "catch-all route must redirect to '/'");
});

test('route paths and names are unique and every referenced route file exists', () => {
  const source = readRouterSource();
  const blocks = findRouteBlocks(source);

  const paths = blocks.map((route) => route.path);
  assert.equal(new Set(paths).size, paths.length, 'route paths must be unique');

  const names = blocks
    .map((route) => route.block.match(/\bname\s*:\s*(['"])(.*?)\1/))
    .filter(Boolean)
    .map((match) => match[2]);
  assert.equal(new Set(names).size, names.length, 'route names must be unique');

  for (const route of blocks) {
    if (!/\bcomponent\s*:/.test(route.block)) continue;
    assert.ok(resolveRouteComponent(source, route.block), `route '${route.path}' component file must exist`);
  }

  const localImports = [...source.matchAll(/\bfrom\s+(['"])(\.[^'"]+)\1/g)].map((match) => match[2]);
  for (const specifier of localImports) {
    assert.ok(resolveLocalImport(routerPath, specifier), `local import '${specifier}' must exist`);
  }
});
