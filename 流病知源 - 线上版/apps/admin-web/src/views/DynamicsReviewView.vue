<template>
  <main class="admin-shell review-shell">
    <h1 class="weui-cells__title">待审动态队列</h1>

    <!-- 第一横区：常显标题、来源、待审状态、失败阻断原因与主要动作 -->
    <section class="weui-cells review-primary" aria-label="队列概览">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <h2>待审动态（人工译稿核发）</h2>
        </div>
        <div class="weui-cell__ft">{{ loadedItems.length }} 条</div>
      </div>
      <div v-if="blockingCode" class="weui-cell" role="alert">
        <div class="weui-cell__bd">
          <p>阻断原因：{{ blockingCode }}</p>
        </div>
      </div>
    </section>

    <!-- 第二横区：状态筛选与 cursor 分页（limit ≤ 50） -->
    <form class="weui-cells weui-cells_form review-secondary" aria-label="队列筛选与分页" @submit.prevent="applyFilter">
      <div class="weui-cell">
        <div class="weui-cell__hd"><label class="weui-label" for="review-status">状态筛选</label></div>
        <div class="weui-cell__bd">
          <select
            id="review-status"
            v-model="selectedStatus"
            class="weui-select"
            name="status"
            aria-label="状态筛选"
          >
            <option value="PENDING_REVIEW">PENDING_REVIEW</option>
            <option value="FAILED">FAILED</option>
          </select>
        </div>
        <div class="weui-cell__ft">
          <button type="submit" class="weui-btn weui-btn_mini weui-btn_primary">筛选</button>
        </div>
      </div>
    </form>

    <p v-if="pageError" class="review-error" role="alert">{{ pageError }}</p>

    <!-- 左侧纵轴：每项可展开，按需显示原文与译稿对照 -->
    <section class="review-list" aria-label="待审动态条目">
      <article
        v-for="item in loadedItems"
        :key="item.id"
        class="weui-cells review-item"
      >
        <div class="weui-cell">
          <div class="weui-cell__bd">
            <p class="review-item__title">{{ item.title }}</p>
            <p class="review-item__source">{{ item.source.sourceName }}</p>
            <p class="review-item__status">状态：{{ item.status }}</p>
            <p v-if="item.failedStage || item.errorCode" class="review-item__block">
              阻断原因：{{ item.failedStage ?? '未知阶段' }} / {{ item.errorCode ?? '未知错误码' }}
            </p>
          </div>
          <div class="weui-cell__ft">
            <button
              type="button"
              class="weui-btn weui-btn_mini weui-btn_primary"
              :aria-expanded="expanded[item.id] === true"
              :aria-label="`${expanded[item.id] ? '收起' : '展开'} ${item.title} 原文与译稿对照`"
              @click="toggleItem(item.id)"
            >
              {{ expanded[item.id] ? '收起' : '展开对照' }}
            </button>
          </div>
        </div>
        <div v-if="expanded[item.id]" class="review-item__detail" :aria-label="`${item.title} 原文与译稿对照`">
          <div class="review-column review-column--source">
            <h4>原文</h4>
            <p class="review-item__orig-title">{{ item.title }}</p>
            <p class="review-item__summary">{{ item.summary }}</p>
            <a :href="item.canonicalUrl" target="_blank" rel="noopener noreferrer">查看原文</a>
          </div>
          <div class="review-column review-column--translation">
            <h4>译稿</h4>
            <p class="review-item__zh-title">{{ item.titleZhDraft ?? '无中文译稿草稿' }}</p>
            <p class="review-item__zh-summary">{{ item.summaryZhDraft ?? '无中文摘要草稿' }}</p>
          </div>
        </div>
      </article>

      <p v-if="!loading && loadedItems.length === 0" class="review-empty" role="status">
        当前筛选条件下暂无待审动态。
      </p>
    </section>

    <nav class="weui-cells review-pagination" aria-label="分页">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <button
            type="button"
            class="weui-btn weui-btn_mini weui-btn_default"
            :disabled="!hasPrev"
            aria-label="上一页"
            @click="prevPage"
          >上一页</button>
        </div>
        <div class="weui-cell__ft">
          <button
            type="button"
            class="weui-btn weui-btn_mini weui-btn_primary"
            :disabled="!hasNext"
            aria-label="下一页"
            @click="nextPage"
          >下一页</button>
        </div>
      </div>
    </nav>
  </main>
</template>

<script lang="ts">
// Pure helpers live in the normal (non-setup) script block so they can be
// imported/tested in isolation. No Vue, storage or network dependency here.
import type { components } from '@liubing/contracts';

export type AdminDynamicQueueItem = components['schemas']['AdminDynamicQueueItem'];
export type QueueStatus = 'PENDING_REVIEW' | 'FAILED';
export type QueueResponse = { items: AdminDynamicQueueItem[]; nextCursor: string | null };

export function appendPage(
  items: AdminDynamicQueueItem[],
  page: QueueResponse,
): AdminDynamicQueueItem[] {
  const seen = new Set(items.map((item) => item.id));
  const appended = page.items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  return [...items, ...appended];
}

export function blockingReason(item: AdminDynamicQueueItem): string {
  return [item.failedStage, item.errorCode].filter(Boolean).join(' / ');
}

export function isAuthError(status: number): boolean {
  return status === 401;
}

export function isForbidden(status: number): boolean {
  return status === 403;
}

export function isInvalidCursor(status: number, code: string): boolean {
  return status === 400 && code === 'PAGINATION_CURSOR_INVALID';
}
</script>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { adminFetch, queuePath } from '../admin/apiClient';

const router = useRouter();
const selectedStatus = ref<QueueStatus>('PENDING_REVIEW');
const appliedStatus = ref<QueueStatus>('PENDING_REVIEW');
const loadedItems = ref<AdminDynamicQueueItem[]>([]);
const cursors: string[] = [];
const cursor = ref<string | null>(null);
const nextCursor = ref<string | null>(null);
const pageIndex = ref(0);
const expanded = ref<Record<string, boolean>>({});
const loading = ref(false);
const pageError = ref('');
const blockingCode = ref('');

const hasNext = computed(() => nextCursor.value !== null);
const hasPrev = computed(() => pageIndex.value > 0);
const pageSize = 20;

function saveScroll(): void {
  try {
    sessionStorage.setItem('adminReviewScrollY', String(window.scrollY));
  } catch {
    // Storage may be unavailable; scroll restoration is best-effort.
  }
}

function restoreScroll(): void {
  try {
    const raw = sessionStorage.getItem('adminReviewScrollY');
    if (raw) window.scrollTo(0, Number(raw) || 0);
  } catch {
    // Ignore unavailable storage.
  }
}

function toggleItem(id: string): void {
  const current = expanded.value[id] === true;
  expanded.value = { ...expanded.value, [id]: !current };
}

function applyFilter(): void {
  saveScroll();
  appliedStatus.value = selectedStatus.value;
  cursor.value = null;
  cursors.length = 0;
  pageIndex.value = 0;
  expanded.value = {};
  void loadQueue(true);
}

function prevPage(): void {
  if (!hasPrev.value) return;
  saveScroll();
  pageIndex.value -= 1;
  cursor.value = cursors[pageIndex.value] ?? null;
  void loadQueue(true);
}

function nextPage(): void {
  if (!hasNext.value || !nextCursor.value) return;
  saveScroll();
  cursors[pageIndex.value + 1] = nextCursor.value;
  pageIndex.value += 1;
  cursor.value = nextCursor.value;
  // Append the new page to the accumulated queue; never clear already-loaded
  // items, otherwise two pages can never be concatenated in order.
  void loadQueue(false);
}

async function loadQueue(reset: boolean): Promise<void> {
  loading.value = true;
  pageError.value = '';
  blockingCode.value = '';
  if (reset) loadedItems.value = [];
  try {
    const page = await adminFetch<QueueResponse>(
      queuePath(appliedStatus.value, cursor.value, pageSize),
    );
    loadedItems.value = appendPage(loadedItems.value, page);
    nextCursor.value = page.nextCursor;
    const failed = page.items.find((item) => item.failedStage || item.errorCode);
    if (failed) blockingCode.value = blockingReason(failed);
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    if (isInvalidCursor(err.status ?? 0, err.code ?? '')) {
      await router.replace('/');
      return;
    }
    if (isAuthError(err.status ?? 0)) {
      // adminFetch already cleared the stale token; send the reviewer to the
      // login entry so credentials can be re-entered at runtime.
      await router.replace('/login');
      return;
    }
    if (isForbidden(err.status ?? 0)) {
      pageError.value = '无权限查看待审动态队列。';
    } else {
      pageError.value = err.message ?? '加载待审动态队列失败，请稍后重试。';
    }
    nextCursor.value = null;
  } finally {
    loading.value = false;
  }
}

onMounted(() => {
  restoreScroll();
  void loadQueue(true);
});
onActivated(() => {
  restoreScroll();
});
</script>

<style scoped>
.admin-shell {
  max-width: 1200px;
  margin: 24px auto;
  padding: 0 16px;
}
.review-primary,
.review-secondary {
  margin-bottom: 12px;
}
.review-item {
  margin-bottom: 12px;
}
.review-item__title,
.review-item__source,
.review-item__status,
.review-item__block {
  margin: 4px 0;
}
.review-item__detail {
  display: flex;
  gap: 16px;
  padding: 12px 16px;
}
.review-column {
  flex: 1 1 0;
  min-width: 0;
}
.review-error,
.review-empty {
  margin: 12px 0;
}
.review-pagination {
  margin-top: 12px;
}
@media (max-width: 640px) {
  .review-item__detail {
    flex-direction: column;
  }
}
</style>
