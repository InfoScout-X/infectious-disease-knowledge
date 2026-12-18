<template>
  <view class="page">
    <mp-searchbar placeholder="搜索中文/英文病名或别名" />
    <mp-cells title="传染病科普目录（免登录可查）">
      <mp-cell
        v-for="item in items"
        :key="item.diseaseCode"
        link
        :title="item.nameZh"
        :footer="`v${item.articleVersion}`"
      />
      <view v-if="items.length === 0" class="weui-loadmore weui-loadmore_line">
        <text class="weui-loadmore__tips">待加载已核发科普内容</text>
      </view>
    </mp-cells>
  </view>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import type { components } from '@liubing/contracts';

type DiseaseItem = components['schemas']['KnowledgeDiseaseItem'];
const items = ref<DiseaseItem[]>([]);
</script>
