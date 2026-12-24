<template>
  <main class="admin-shell review-shell">
    <h1 class="weui-cells__title">待审动态队列</h1>

    <!-- 第一横区：常显标题、来源、待审状态、失败阻断原因与主要动作 -->
    <section class="weui-cells review-primary" aria-label="队列概览">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <h2>待审动态（人工译稿核发）</h2>
          <p class="review-focus-note">核验重点：标题、机构、日期与译稿一致；日期常显，译稿按需展开核对。</p>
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
            <p class="review-item__date">原发日期：{{ item.eventDate ?? '未提供' }}</p>
            <p class="review-item__status">状态：{{ item.status }} / 译稿：{{ item.translationStatus }}</p>
            <p v-if="item.failedStage || item.errorCode" class="review-item__block">
              阻断原因：{{ item.failedStage ?? '未知阶段' }} / {{ item.errorCode ?? '未知错误码' }}
            </p>
          </div>
          <div class="weui-cell__ft">
            <button
              type="button"
              class="weui-btn weui-btn_mini weui-btn_primary"
              :aria-expanded="expanded[item.id] === true"
              :aria-controls="`review-detail-${item.id}`"
              :aria-label="`${expanded[item.id] ? '收起' : '展开'} ${item.title} 原文与译稿对照`"
              @click="toggleItem(item.id, $event)"
            >
              {{ expanded[item.id] ? '收起' : '展开对照' }}
            </button>
            <button
              type="button"
              class="weui-btn weui-btn_mini weui-btn_primary review-item__review"
              :disabled="isReviewed(item.status)"
              @click="openPanel(item.id, $event)"
            >审核</button>
          </div>
        </div>
        <div
          v-if="expanded[item.id]"
          :id="`review-detail-${item.id}`"
          class="review-item__detail"
          :aria-label="`${item.title} 原文与译稿对照`"
        >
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

    <!-- 审核面板：高风险动作二次确认，禁止预勾授权，失败按状态分类提示 -->
    <div
      v-if="reviewItem"
      class="review-panel-backdrop"
      @click.self="closePanel()"
    >
      <section
        ref="panelRef"
        class="weui-cells weui-cells_form review-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="review-panel-title"
        @keydown.esc="closePanel()"
      >
        <div class="weui-cell">
          <div class="weui-cell__bd">
            <h2 id="review-panel-title">审核动态：{{ reviewItem.title }}</h2>
            <p class="review-panel__context">{{ reviewItem.source.sourceName }} / {{ reviewItem.eventDate ?? '未提供日期' }}</p>
          </div>
          <div class="weui-cell__ft">
            <button type="button" class="weui-btn weui-btn_mini weui-btn_default" aria-label="关闭审核面板" @click="closePanel()">关闭</button>
          </div>
        </div>

        <p v-if="panelError" class="review-error" role="alert">{{ panelError }}</p>

        <div class="weui-cell">
          <div class="weui-cell__bd">
            <label class="weui-label" for="review-action">审核动作</label>
            <select id="review-action" v-model="selectedAction" class="weui-select" aria-label="审核动作">
              <option value="PUBLISH">PUBLISH（发布）</option>
              <option value="REJECT">REJECT（驳回）</option>
              <option value="ARCHIVE">ARCHIVE（归档）</option>
            </select>
          </div>
        </div>

        <template v-if="selectedAction === 'PUBLISH'">
          <div class="weui-cell">
            <div class="weui-cell__bd">
              <label class="weui-label" for="review-accept">接受完整 AI 译稿</label>
              <input
                id="review-accept"
                v-model="acceptDraft"
                type="checkbox"
                :checked="false"
              />
            </div>
          </div>
          <div v-if="!acceptDraft" class="publish-override">
            <div class="weui-cell">
              <div class="weui-cell__bd">
                <label class="weui-label" for="review-title">人工中文标题（≤300）</label>
                <input id="review-title" v-model="manualTitle" class="weui-input" type="text" maxlength="300" />
              </div>
            </div>
            <div class="weui-cell">
              <div class="weui-cell__bd">
                <label class="weui-label" for="review-summary">人工中文摘要（≤1000）</label>
                <textarea id="review-summary" v-model="manualSummary" class="weui-textarea" maxlength="1000" rows="3"></textarea>
              </div>
            </div>
          </div>
        </template>

        <div v-else class="weui-cell">
          <div class="weui-cell__bd">
            <label class="weui-label" for="review-reason">原因（2–200 字，必填）</label>
            <textarea id="review-reason" v-model="reason" class="weui-textarea" maxlength="200" rows="3"></textarea>
          </div>
        </div>

        <div v-if="pendingAction" class="weui-cell review-confirm" role="alertdialog" aria-labelledby="review-confirm-title">
          <div class="weui-cell__bd">
            <p id="review-confirm-title">二次确认：{{ pendingAction }}</p>
            <p>即将执行 {{ pendingAction }}，影响范围：{{ reviewItem.title }}。授权需本人确认，未预勾。</p>
            <p class="review-confirm__reason">操作原因：{{ pendingAction === 'PUBLISH' ? '核发中文译稿' : reason }}</p>
            <label class="weui-label" for="review-confirm-check">我已核对并授权本次操作</label>
            <input id="review-confirm-check" ref="confirmCheckRef" v-model="confirmChecked" type="checkbox" :checked="false" />
          </div>
        </div>

        <div class="weui-cell">
          <div class="weui-cell__bd">
            <button
              v-if="!pendingAction"
              type="button"
              class="weui-btn weui-btn_primary"
              :disabled="submitting"
              @click="requestTransition"
            >提交审核</button>
            <template v-else>
              <button type="button" class="weui-btn weui-btn_warn" :disabled="!confirmChecked || submitting" @click="confirmTransition">确认执行</button>
              <button type="button" class="weui-btn weui-btn_default" :disabled="submitting" @click="cancelTransition">取消</button>
            </template>
          </div>
        </div>
      </section>
    </div>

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
export type AdminDynamicTransitionRequest = components['schemas']['AdminDynamicTransitionRequest'];
export type AdminDynamicTransitionResponse = components['schemas']['AdminDynamicTransitionResponse'];
export type TransitionAction = AdminDynamicTransitionRequest['action'];
export type QueueStatus = 'PENDING_REVIEW' | 'FAILED';
export type QueueResponse = { items: AdminDynamicQueueItem[]; nextCursor: string | null };
export type DraftInput = {
  acceptDraft?: unknown;
  title?: unknown;
  summary?: unknown;
  reason?: unknown;
  overrides?: unknown;
};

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

export const TITLE_MAX = 300;
export const SUMMARY_MAX = 1000;
export const REASON_MIN = 2;
export const REASON_MAX = 200;

function isBlank(value: unknown): boolean {
  return typeof value !== 'string' || value.trim() === '';
}

function reasonOf(value: unknown): string | null {
  return typeof value === 'string' ? value.trim() : null;
}

/**
 * Builds the exact transition request body from a loaded queue item and the
 * panel draft. Never logs or echoes credentials; `reason` is returned only as
 * request data for the transport layer, which does not log request bodies.
 * Throws a ValidationError-style Error before any network call on bad input.
 */
export function buildTransitionPayload(
  action: TransitionAction,
  item: AdminDynamicQueueItem | null | undefined,
  draftInput: DraftInput | null | undefined,
): AdminDynamicTransitionRequest {
  if (action !== 'PUBLISH' && action !== 'REJECT' && action !== 'ARCHIVE') {
    throw new Error('未知审核动作，请重新选择。');
  }
  if (!item || typeof item.id !== 'string' || item.id === '') {
    throw new Error('动态条目缺失，请重新加载队列。');
  }
  const rawVersion: unknown = (item as { version?: unknown }).version;
  const expectedVersion = Number(rawVersion);
  if (!Number.isInteger(expectedVersion) || expectedVersion < 0) {
    throw new Error('条目版本无效，请重新加载队列。');
  }
  const draft = draftInput ?? {};
  const providedOverrides: unknown = draft.overrides;

  if (action === 'PUBLISH') {
    const useDraft = draft.acceptDraft === true;
    let title: string;
    let summary: string;
    if (providedOverrides !== undefined) {
      // A pre-built override object is allowed only for the human title/summary
      // pair; auxiliary field overrides must be reviewed in the backend flow.
      if (typeof providedOverrides !== 'object' || providedOverrides === null) {
        throw new Error('覆盖内容无效。');
      }
      const raw = providedOverrides as { title?: unknown; summary?: unknown };
      if (!isBlank(raw.title) && typeof raw.title === 'string') draft.title = raw.title;
      if (!isBlank(raw.summary) && typeof raw.summary === 'string') draft.summary = raw.summary;
    }
    if (useDraft) {
      if (isBlank(item.titleZhDraft) || isBlank(item.summaryZhDraft)) {
        throw new Error('接受 AI 译稿需要完整的中文标题与摘要，请人工输入。');
      }
      const draftTitle: string = item.titleZhDraft as string;
      const draftSummary: string = item.summaryZhDraft as string;
      title = draftTitle.trim();
      summary = draftSummary.trim();
    } else {
      if (isBlank(draft.title) || isBlank(draft.summary)) {
        throw new Error('发布必须填写中文标题与摘要，或选择接受完整 AI 译稿。');
      }
      const manualTitle: string = draft.title as string;
      const manualSummary: string = draft.summary as string;
      title = manualTitle.trim();
      summary = manualSummary.trim();
    }
    if (title.length > TITLE_MAX) throw new Error(`中文标题不能超过 ${TITLE_MAX} 字。`);
    if (summary.length > SUMMARY_MAX) throw new Error(`中文摘要不能超过 ${SUMMARY_MAX} 字。`);
    // acceptDraft must mirror the actual choice: true only when the complete AI
    // draft is accepted; a human title/summary override must stay false so the
    // backend does not mistake it for a whole-draft acceptance.
    return {
      action,
      expectedVersion,
      reason: null,
      acceptDraft: useDraft,
      overrides: { title, summary },
    };
  }

  const reason = reasonOf(draft.reason);
  if (reason === null || reason.length < REASON_MIN || reason.length > REASON_MAX) {
    throw new Error(`原因需为 ${REASON_MIN}–${REASON_MAX} 字。`);
  }
  // REJECT/ARCHIVE never accept the draft and never carry any override field.
  return { action, expectedVersion, reason, acceptDraft: false, overrides: null };
}

export function isConflict(status: number): boolean {
  return status === 409;
}

export function isBadRequest(status: number): boolean {
  return status === 400;
}
</script>

<script setup lang="ts">
import { computed, nextTick, onActivated, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { adminFetch, queuePath, transitionPath } from '../admin/apiClient';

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

const reviewItemId = ref<string | null>(null);
const reviewItem = computed<AdminDynamicQueueItem | null>(
  () => loadedItems.value.find((item) => item.id === reviewItemId.value) ?? null,
);
const panelRef = ref<HTMLElement | null>(null);
const confirmCheckRef = ref<HTMLInputElement | null>(null);
const selectedAction = ref<TransitionAction>('PUBLISH');
const acceptDraft = ref(false);
const manualTitle = ref('');
const manualSummary = ref('');
const reason = ref('');
const pendingAction = ref<TransitionAction | null>(null);
const confirmChecked = ref(false);
const submitting = ref(false);
const panelError = ref('');
const lastFocused = ref<HTMLElement | null>(null);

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

function toggleItem(id: string, event?: Event): void {
  lastFocused.value = (event?.currentTarget as HTMLElement | null) ?? null;
  const current = expanded.value[id] === true;
  expanded.value = { ...expanded.value, [id]: !current };
}

function isReviewed(status: AdminDynamicQueueItem['status']): boolean {
  return status === 'PUBLISHED' || status === 'REJECTED' || status === 'ARCHIVED';
}

function resetDraft(): void {
  selectedAction.value = 'PUBLISH';
  acceptDraft.value = false;
  manualTitle.value = '';
  manualSummary.value = '';
  reason.value = '';
  pendingAction.value = null;
  confirmChecked.value = false;
  submitting.value = false;
  panelError.value = '';
}

function openPanel(id: string, event?: Event): void {
  if (!loadedItems.value.some((item) => item.id === id)) return;
  lastFocused.value = (event?.currentTarget as HTMLElement | null) ?? null;
  resetDraft();
  reviewItemId.value = id;
  void nextTick(() => {
    const first = panelRef.value?.querySelector<HTMLElement>(
      'select, input, textarea, button',
    );
    first?.focus();
  });
}

// Template handlers invoke this as `closePanel()` (explicit call) so Vue wraps
// them in `() => closePanel()` and does not forward the DOM Pointer/Keyboard
// event into the boolean `force` parameter (vue-tsc type error TS2345).
function closePanel(force = false): void {
  // Never let Esc/backdrop interrupt an in-flight request; the successful
  // transition path passes force=true after the server confirms the change.
  if (submitting.value && !force) return;
  reviewItemId.value = null;
  resetDraft();
  const target = lastFocused.value;
  lastFocused.value = null;
  void nextTick(() => target?.focus());
}

function requestTransition(): void {
  panelError.value = '';
  try {
    // Validate before requesting confirmation so an invalid draft never reaches
    // the risky-action step or the network.
    buildTransitionPayload(selectedAction.value, reviewItem.value, draftInput());
  } catch (error: unknown) {
    panelError.value = (error as Error).message;
    return;
  }
  pendingAction.value = selectedAction.value;
  confirmChecked.value = false;
  void nextTick(() => confirmCheckRef.value?.focus());
}

function cancelTransition(): void {
  pendingAction.value = null;
  confirmChecked.value = false;
  panelError.value = '';
}

function draftInput(): DraftInput {
  return {
    acceptDraft: acceptDraft.value,
    title: manualTitle.value,
    summary: manualSummary.value,
    reason: reason.value,
  };
}

function applyTransitionResponse(response: AdminDynamicTransitionResponse): void {
  loadedItems.value = loadedItems.value.map((item) =>
    item.id === response.id
      ? {
          ...item,
          status: response.status,
          translationStatus: response.translationStatus,
          version: response.version,
          failedStage: null,
          errorCode: null,
        }
      : item,
  );
}

function transitionErrorMessage(status: number, fallback: string): string {
  if (isConflict(status)) return '版本冲突：条目已被他人更新，请关闭面板刷新队列后重试，本地状态未改变。';
  if (isForbidden(status)) return '无权限执行该审核动作，本地状态未改变。';
  if (isBadRequest(status)) return `请求无效（400）：${fallback} 本地状态未改变。`;
  return fallback;
}

async function confirmTransition(): Promise<void> {
  if (!reviewItem.value || !confirmChecked.value || submitting.value || !pendingAction.value) return;
  const action = pendingAction.value;
  let payload: AdminDynamicTransitionRequest;
  try {
    payload = buildTransitionPayload(action, reviewItem.value, draftInput());
  } catch (error: unknown) {
    panelError.value = (error as Error).message;
    return;
  }
  submitting.value = true;
  panelError.value = '';
  try {
    const response = await adminFetch<AdminDynamicTransitionResponse>(
      transitionPath(reviewItem.value.id),
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      },
    );
    applyTransitionResponse(response);
    closePanel(true);
    void loadQueue(false);
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    if (isAuthError(err.status ?? 0)) {
      // adminFetch already cleared the stale token; credentials are re-entered
      // at runtime on the login form, never stored in code or logs.
      await router.replace('/login');
      return;
    }
    panelError.value = transitionErrorMessage(err.status ?? 0, err.message ?? '审核动作失败，请稍后重试。');
  } finally {
    submitting.value = false;
  }
}

function onPanelKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && reviewItemId.value) {
    event.preventDefault();
    closePanel();
  }
}

onMounted(() => window.addEventListener('keydown', onPanelKeydown));
onUnmounted(() => window.removeEventListener('keydown', onPanelKeydown));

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
.review-item__date,
.review-item__status,
.review-item__block {
  margin: 4px 0;
}
.review-focus-note {
  margin: 4px 0 0;
  font-size: 13px;
  color: #576b95;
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
.review-panel-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.4);
}
.review-panel {
  width: min(560px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}
.review-panel__context {
  margin: 4px 0 0;
  color: #888;
}
.review-panel .weui-cell {
  align-items: flex-start;
}
.review-confirm {
  background: #fff4f4;
}
.review-confirm__reason {
  margin: 4px 0;
  color: #888;
}
@media (max-width: 640px) {
  .review-panel-backdrop {
    padding: 8px;
  }
}
@media (max-width: 640px) {
  .review-item__detail {
    flex-direction: column;
  }
}
</style>
