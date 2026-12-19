<template>
  <main class="admin-shell">
    <header class="weui-cells__title">
      <h1>流病知源 · 运营与内容审核工作台（WeUI Web）</h1>
    </header>
    <section class="weui-cells">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <p>待审动态队列（人工译稿核发）</p>
        </div>
        <div class="weui-cell__ft">{{ queueCount }} 条待审</div>
      </div>
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <p>科普文章版本流转（DRAFT → IN_REVIEW → PUBLISHED）</p>
        </div>
        <div class="weui-cell__ft">
          <RouterLink to="/knowledge" class="weui-btn weui-btn_mini weui-btn_primary">进入审核</RouterLink>
        </div>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { ref } from 'vue';
import { RouterLink } from 'vue-router';
import type { components } from '@liubing/contracts';

type QueueItem = components['schemas']['AdminDynamicQueueItem'];
const queueItems = ref<QueueItem[]>([]);
const queueCount = ref<number>(queueItems.value.length);
</script>

<style scoped>
.admin-shell {
  max-width: 1200px;
  margin: 24px auto;
  padding: 0 16px;
}
</style>
