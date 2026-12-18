import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

if (allDeps['weui-miniprogram'] !== '1.5.6') {
  throw new Error(`Expected locked weui-miniprogram@1.5.6, got ${allDeps['weui-miniprogram']}`);
}

const FORBIDDEN = ['@dcloudio/uni-ui', 'uni-ui', 'element-plus', 'vant', 'uview-ui', 'uview-plus', 'wot-design-uni'];
for (const bad of FORBIDDEN) {
  if (allDeps[bad]) {
    throw new Error(`Forbidden UI library detected in client-uniapp: ${bad}`);
  }
}

const manifestJson = JSON.parse(fs.readFileSync(path.join(appDir, 'src', 'manifest.json'), 'utf8'));
if (manifestJson?.['mp-weixin']?.useExtendedLib?.weui) {
  throw new Error('Do not enable mp-weixin.useExtendedLib.weui alongside local wxcomponents copy (§2.4)');
}

const appVue = fs.readFileSync(path.join(appDir, 'src', 'App.vue'), 'utf8');
if (!appVue.includes('/wxcomponents/weui-miniprogram/weui-wxss/dist/style/weui.wxss')) {
  throw new Error('src/App.vue must import /wxcomponents/weui-miniprogram/weui-wxss/dist/style/weui.wxss');
}

const wxRoot = path.join(appDir, 'src', 'wxcomponents', 'weui-miniprogram');
const stylePath = path.join(wxRoot, 'weui-wxss', 'dist', 'style', 'weui.wxss');
if (!fs.existsSync(stylePath)) {
  throw new Error(`Missing synced WeUI style: ${stylePath}`);
}

const pagesJson = JSON.parse(fs.readFileSync(path.join(appDir, 'src', 'pages.json'), 'utf8'));
const registered = new Set();
for (const page of pagesJson.pages ?? []) {
  const using = page?.style?.usingComponents ?? {};
  for (const val of Object.values(using)) {
    if (typeof val === 'string' && val.startsWith('/wxcomponents/weui-miniprogram/')) {
      registered.add(val.replace('/wxcomponents/weui-miniprogram/', ''));
    }
  }
}

if (registered.size === 0) {
  throw new Error('No WeUI components registered in src/pages.json');
}

function verifyComponentAndDeps(rel, seen = new Set()) {
  if (seen.has(rel)) return;
  seen.add(rel);
  for (const ext of ['.json', '.wxml', '.js']) {
    const f = path.join(wxRoot, `${rel}${ext}`);
    if (!fs.existsSync(f)) {
      throw new Error(`Missing WeUI component file: ${f}`);
    }
  }
  const meta = JSON.parse(fs.readFileSync(path.join(wxRoot, `${rel}.json`), 'utf8'));
  const baseDir = path.posix.dirname(rel);
  for (const dep of Object.values(meta.usingComponents ?? {})) {
    if (typeof dep !== 'string') continue;
    const depRel = dep.startsWith('/')
      ? dep.replace(/^\/+/, '')
      : path.posix.normalize(path.posix.join(baseDir, dep));
    verifyComponentAndDeps(depRel, seen);
  }
}

const checked = new Set();
for (const rel of registered) {
  verifyComponentAndDeps(rel, checked);
}

const buildDir = path.join(appDir, 'dist', 'build', 'mp-weixin');
if (fs.existsSync(buildDir)) {
  const builtAppWxss = path.join(buildDir, 'app.wxss');
  if (!fs.existsSync(builtAppWxss)) {
    throw new Error('Missing built mp-weixin app.wxss');
  }
  const builtAppWxssContent = fs.readFileSync(builtAppWxss, 'utf8');
  if (!builtAppWxssContent.includes('/wxcomponents/weui-miniprogram/weui-wxss/dist/style/weui.wxss')) {
    throw new Error('Built mp-weixin app.wxss must import /wxcomponents/weui-miniprogram/weui-wxss/dist/style/weui.wxss');
  }
  const builtWxRoot = path.join(buildDir, 'wxcomponents', 'weui-miniprogram');
  if (!fs.existsSync(path.join(builtWxRoot, 'weui-wxss', 'dist', 'style', 'weui.wxss'))) {
    throw new Error('Built mp-weixin missing wxcomponents/weui-miniprogram/weui-wxss/dist/style/weui.wxss');
  }
  for (const rel of checked) {
    for (const ext of ['.json', '.wxml', '.js']) {
      if (!fs.existsSync(path.join(builtWxRoot, `${rel}${ext}`))) {
        throw new Error(`Built mp-weixin missing WeUI component output: ${rel}${ext}`);
      }
    }
  }
}

console.log(`PASS: client-uniapp WeUI check (${checked.size} components verified, locked 1.5.6)`);
