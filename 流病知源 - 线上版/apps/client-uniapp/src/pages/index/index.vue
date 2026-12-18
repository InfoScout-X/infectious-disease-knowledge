<template>
  <view class="page">
    <view class="weui-panel weui-panel_access">
      <view class="weui-panel__hd">紧急求助与公共说明（始终可用）</view>
      <view class="weui-panel__bd">
        <view class="weui-media-box weui-media-box_text">
          <view class="weui-media-box__title">如出现呼吸困难、意识改变或高危暴露，请立即拨打 120 或前往急诊</view>
          <view class="weui-media-box__desc">断网或未登录时仍可随时使用求助说明与本地就诊信息手填整理。</view>
        </view>
      </view>
    </view>

    <mp-cells title="选择当前任务">
      <mp-cell link title="信息整理与问答" footer="本人 / 代述 / 查知识" @click="go('/pages/qa/index')" />
      <mp-cell link title="传染病科普" footer="免登录浏览" @click="go('/pages/knowledge/index')" />
      <mp-cell link title="官方疫情动态" footer="最近发布 / 有效指引" @click="go('/pages/dynamics/index')" />
      <mp-cell link title="我的与授权管理" footer="常住地与隐私控制" @click="go('/pages/profile/index')" />
    </mp-cells>

    <mp-dialog
      title="公共求助说明"
      :show="showHelp"
      :buttons="[{ text: '知道了' }]"
      @buttontap="showHelp = false"
    >
      <view>本工具仅提供科普参考与就诊事实整理，不作诊断或治疗依据。</view>
    </mp-dialog>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { components } from '@liubing/contracts';

type SafetyPreview = components['schemas']['Safety'];
const showHelp = ref(false);
const defaultSafety: SafetyPreview = {
  mode: 'GUIDANCE',
  level: 'NOT_ASSESSED',
  message: '如有紧急情况，请立即联系当地急救服务。',
  ruleVersion: null,
};

function go(url: string) {
  if (!defaultSafety.message) return;
  uni.navigateTo({ url });
}
</script>
