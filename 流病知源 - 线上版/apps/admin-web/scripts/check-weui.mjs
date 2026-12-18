import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const appDir = path.resolve(__dirname, '..');

const pkg = JSON.parse(fs.readFileSync(path.join(appDir, 'package.json'), 'utf8'));
const allDeps = { ...pkg.dependencies, ...pkg.devDependencies };

if (allDeps.weui !== '2.6.26') {
  throw new Error(`Expected locked weui@2.6.26, got ${allDeps.weui}`);
}

const FORBIDDEN = ['element-plus', 'ant-design-vue', 'naive-ui', 'weui-miniprogram', '@dcloudio/uni-ui'];
for (const bad of FORBIDDEN) {
  if (allDeps[bad]) {
    throw new Error(`Forbidden UI package in admin-web: ${bad}`);
  }
}

const mainTs = fs.readFileSync(path.join(appDir, 'src', 'main.ts'), 'utf8');
if (!mainTs.includes('weui/dist/style/weui.min.css')) {
  throw new Error('admin-web src/main.ts must import weui/dist/style/weui.min.css');
}

const distDir = path.join(appDir, 'dist', 'assets');
if (fs.existsSync(distDir)) {
  const cssFiles = fs.readdirSync(distDir).filter((f) => f.endsWith('.css'));
  const hasWeuiCss = cssFiles.some((f) =>
    fs.readFileSync(path.join(distDir, f), 'utf8').includes('weui-btn'),
  );
  if (!hasWeuiCss) {
    throw new Error('Built admin-web CSS missing WeUI styles');
  }
}

console.log('PASS: admin-web WeUI check (locked 2.6.26, zero forbidden packages)');
