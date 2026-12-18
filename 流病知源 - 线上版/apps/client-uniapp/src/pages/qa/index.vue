<template>
  <view class="page">
    <view class="weui-panel weui-panel_access">
      <view class="weui-panel__hd">安全提示优先</view>
      <view class="weui-panel__bd">
        <view class="weui-media-box weui-media-box_text">
          <view class="weui-media-box__title">{{ view?.safety.message ?? '如有紧急情况，请立即联系当地急救服务。' }}</view>
          <view class="weui-media-box__desc">{{ view?.notice ?? '仅供科普，未覆盖全部疾病。' }}</view>
        </view>
      </view>
    </view>

    <mp-form>
      <mp-cells title="事实与原话输入（当前页面内存保存）">
        <mp-cell title="主体" :footer="subject" />
      </mp-cells>
    </mp-form>

    <mp-half-screen-dialog :show="false" title="核实事实" />
    <mp-dialog :show="false" title="隐私与健康处理说明" />
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { components } from '@liubing/contracts';

type QaView = components['schemas']['View'];
const subject = ref<QaView['subject']>('SELF');
const view = ref<QaView | null>(null);
</script>
