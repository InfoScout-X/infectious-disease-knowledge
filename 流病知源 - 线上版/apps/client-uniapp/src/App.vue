<script setup lang="ts">
import { onLaunch } from '@dcloudio/uni-app';

onLaunch(() => {
  // 公共求助信息随包可用，健康草稿仅当前页内存保存
});
</script>

<style>
/* weui.wxss 在构建阶段由 vite.config.ts 注入到 app.wxss：@import "/wxcomponents/weui-miniprogram/weui-wxss/dist/style/weui.wxss" */

page {
  background-color: #f7f7f7;
  color: #191919;
  font-size: 16px;
}
</style>
