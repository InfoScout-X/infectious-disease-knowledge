<template>
  <main class="admin-shell">
    <header class="weui-cells__title">
      <h1>流病知源 · 运营与内容审核工作台（WeUI Web）</h1>
    </header>
    <section class="weui-cells">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <p>待审动态队列（人工译稿核发）</p>
          <p v-if="queueError" class="admin-home__error" role="alert">{{ queueError }}</p>
          <p v-else-if="queueCount === 0">暂无待审</p>
          <p v-if="hasMore">还有更多</p>
        </div>
        <div class="weui-cell__ft">{{ queueCount }} 条待审</div>
      </div>
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <RouterLink to="/knowledge" class="weui-btn weui-btn_mini weui-btn_primary">进入审核</RouterLink>
        </div>
        <div class="weui-cell__ft">
          <RouterLink to="/dynamics/review" class="weui-btn weui-btn_mini weui-btn_primary">待审动态</RouterLink>
        </div>
      </div>
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <RouterLink to="/sources/runs" class="weui-btn weui-btn_mini weui-btn_primary">手动采集</RouterLink>
        </div>
        <div class="weui-cell__ft">步骤 3 · 官方源</div>
      </div>
    </section>
  </main>
</template>

<script setup lang="ts">
import { onMounted, ref } from 'vue';
import { RouterLink, useRouter } from 'vue-router';
import { adminFetch, queuePath } from '../admin/apiClient';
import type { components } from '@liubing/contracts';

type QueueItem = components['schemas']['AdminDynamicQueueItem'];
type QueueResponse = components['schemas']['AdminDynamicQueueResponse'];

const router = useRouter();
const queueItems = ref<QueueItem[]>([]);
const queueCount = ref<number>(0);
const hasMore = ref(false);
const queueError = ref('');

function isAuthError(status: number): boolean {
  return status === 401;
}

function isForbidden(status: number): boolean {
  return status === 403;
}

function isInvalidCursor(status: number, code: string): boolean {
  return status === 400 && code === 'PAGINATION_CURSOR_INVALID';
}

async function loadQueue(): Promise<void> {
  try {
    const page = await adminFetch<QueueResponse>(queuePath('PENDING_REVIEW', null, 20));
    queueItems.value = Array.isArray(page.items) ? page.items : [];
    queueCount.value = queueItems.value.length;
    hasMore.value = page.nextCursor !== null;
    queueError.value = '';
  } catch (error: unknown) {
    // A failed request must never fabricate a count: leave the queue empty and
    // show nothing but the classified error message.
    queueItems.value = [];
    queueCount.value = 0;
    hasMore.value = false;
    const err = error as { status?: number; code?: string; message?: string };
    if (isInvalidCursor(err.status ?? 0, err.code ?? '')) {
      await router.replace('/');
      return;
    }
    if (isAuthError(err.status ?? 0)) {
      // adminFetch already cleared the stale token; credentials are re-entered
      // at runtime on the login form, never stored in code or logs.
      await router.replace('/login');
      return;
    }
    if (isForbidden(err.status ?? 0)) {
      queueError.value = '无权限查看待审动态队列。';
      return;
    }
    queueError.value = err.message ?? '加载待审动态队列失败，请稍后重试。';
  }
}

onMounted(() => {
  void loadQueue();
});
</script>

<style scoped>
.admin-shell {
  max-width: 1200px;
  margin: 24px auto;
  padding: 0 16px;
}
.admin-home__error {
  color: #e64340;
}
</style>
