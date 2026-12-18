import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);

const pkgJsonPath = require.resolve('weui-miniprogram/package.json');
const pkgRoot = path.dirname(pkgJsonPath);
const pkgMeta = JSON.parse(fs.readFileSync(pkgJsonPath, 'utf8'));
const distDir = path.join(pkgRoot, 'miniprogram_dist');
const targetRoot = path.join(appDir, 'src', 'wxcomponents', 'weui-miniprogram');

const SEED_COMPONENTS = [
  'cells/cells',
  'cell/cell',
  'dialog/dialog',
  'half-screen-dialog/half-screen-dialog',
  'form/form',
  'searchbar/searchbar',
  'toptips/toptips',
  'loading/loading',
  'badge/badge',
];

const COMPONENT_EXTS = ['.json', '.wxml', '.wxss', '.js'];

function ensureDir(dir) {
  fs.mkdirSync(dir, { recursive: true });
}

function copyFileRel(relPath) {
  const src = path.join(distDir, relPath);
  const dst = path.join(targetRoot, relPath);
  if (!fs.existsSync(src)) {
    throw new Error(`Missing file in weui-miniprogram/miniprogram_dist: ${relPath}`);
  }
  ensureDir(path.dirname(dst));
  fs.copyFileSync(src, dst);
}

function copyJsDependencies(jsRelPath, visitedJs) {
  if (visitedJs.has(jsRelPath)) return;
  visitedJs.add(jsRelPath);
  const src = path.join(distDir, jsRelPath);
  if (!fs.existsSync(src)) return;
  copyFileRel(jsRelPath);
  const content = fs.readFileSync(src, 'utf8');
  const reqMatches = content.matchAll(/require\(\s*['"](\.[^'"]+)['"]\s*\)/g);
  for (const m of reqMatches) {
    const depRelRaw = m[1];
    const baseDir = path.dirname(jsRelPath);
    let resolvedRel = path.posix.normalize(path.posix.join(baseDir.replaceAll('\\', '/'), depRelRaw));
    if (!resolvedRel.endsWith('.js')) {
      if (fs.existsSync(path.join(distDir, resolvedRel + '.js'))) {
        resolvedRel += '.js';
      } else if (fs.existsSync(path.join(distDir, resolvedRel, 'index.js'))) {
        resolvedRel = path.posix.join(resolvedRel, 'index.js');
      }
    }
    copyJsDependencies(resolvedRel, visitedJs);
  }
}

const visitedComponents = new Set();
const visitedJs = new Set();

function syncComponent(compRel) {
  const norm = compRel.replaceAll('\\', '/').replace(/^\.\//, '');
  if (visitedComponents.has(norm)) return;
  visitedComponents.add(norm);

  for (const ext of COMPONENT_EXTS) {
    const rel = `${norm}${ext}`;
    if (fs.existsSync(path.join(distDir, rel))) {
      if (ext === '.js') {
        copyJsDependencies(rel, visitedJs);
      } else {
        copyFileRel(rel);
      }
    }
  }

  const jsonPath = path.join(distDir, `${norm}.json`);
  if (fs.existsSync(jsonPath)) {
    const meta = JSON.parse(fs.readFileSync(jsonPath, 'utf8'));
    const using = meta.usingComponents ?? {};
    const baseDir = path.posix.dirname(norm);
    for (const target of Object.values(using)) {
      if (typeof target !== 'string') continue;
      const depNorm = target.startsWith('/')
        ? target.replace(/^\/+/, '')
        : path.posix.normalize(path.posix.join(baseDir, target));
      syncComponent(depNorm);
    }
  }
}

fs.rmSync(targetRoot, { recursive: true, force: true });
ensureDir(targetRoot);

copyFileRel('weui-wxss/dist/style/weui.wxss');
const licenseSrc = path.join(pkgRoot, 'LICENSE');
if (fs.existsSync(licenseSrc)) {
  fs.copyFileSync(licenseSrc, path.join(targetRoot, 'LICENSE'));
}

for (const comp of SEED_COMPONENTS) {
  syncComponent(comp);
}

const manifest = {
  package: pkgMeta.name,
  version: pkgMeta.version,
  components: [...visitedComponents].sort(),
  sharedStyle: 'weui-wxss/dist/style/weui.wxss',
};
fs.writeFileSync(path.join(targetRoot, 'MANIFEST.json'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');
console.log(`PASS: synced weui-miniprogram@${pkgMeta.version} (${visitedComponents.size} components)`);
