<template>
  <view class="page">
    <mp-cells title="官方动态查询（最近发布 / 有效指引分开）">
      <mp-cell
        v-for="item in items"
        :key="item.id"
        :title="item.title"
        :footer="item.geoRelevance"
      />
      <view v-if="items.length === 0" class="weui-media-box weui-media-box_text">
        <view class="weui-media-box__desc">
          在已覆盖来源中未找到符合条件的公开资料，不能据此判断当地是否安全。
        </view>
      </view>
    </mp-cells>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { components } from '@liubing/contracts';

type DynamicItem = components['schemas']['DynamicSummaryItem'];
const items = ref<DynamicItem[]>([]);
</script>
