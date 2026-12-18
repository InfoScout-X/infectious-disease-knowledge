import { defineConfig, type Plugin } from 'vite';
import uni from '@dcloudio/vite-plugin-uni';

const uniPlugin = (uni as unknown as { default?: typeof uni }).default ?? uni;
const WEUI_IMPORT = '@import "/wxcomponents/weui-miniprogram/weui-wxss/dist/style/weui.wxss";';

function injectWeuiAppWxss(): Plugin {
  return {
    name: 'inject-weui-app-wxss',
    enforce: 'post',
    generateBundle(_options, bundle) {
      const appWxss = bundle['app.wxss'];
      if (appWxss && appWxss.type === 'asset') {
        const current = String(appWxss.source ?? '');
        if (!current.includes(WEUI_IMPORT)) {
          appWxss.source = `${WEUI_IMPORT}\n${current}`;
        }
      }
    },
  };
}

export default defineConfig({
  plugins: [uniPlugin(), injectWeuiAppWxss()],
});
