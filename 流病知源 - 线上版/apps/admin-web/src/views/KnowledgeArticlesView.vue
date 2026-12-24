<template>
  <main class="admin-shell knowledge-shell">
    <h1 class="weui-cells__title">科普文章版本列表</h1>

    <!-- 第一横区：常显筛选、游标分页（limit ≤ 50，默认 20）与阻断/错误条 -->
    <section class="weui-cells knowledge-primary" aria-label="文章版本列表概览">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <h2>文章版本（按更新时刻倒序）</h2>
          <p class="knowledge-focus-note">仅展示公开元数据；非公开稿件内容不在此缓存或展示。</p>
        </div>
        <div class="weui-cell__ft">{{ loadedItems.length }} 条</div>
      </div>
      <div v-if="blockingCode" class="weui-cell" role="alert">
        <div class="weui-cell__bd">
          <p>阻断原因：{{ blockingCode }}</p>
        </div>
      </div>
      <p v-if="pageError" class="knowledge-error" role="alert">{{ pageError }}</p>
    </section>

    <form class="weui-cells weui-cells_form knowledge-filter" aria-label="文章筛选与分页" @submit.prevent="applyFilter">
      <div class="weui-cell">
        <div class="weui-cell__hd"><label class="weui-label" for="knowledge-disease">疾病编码</label></div>
        <div class="weui-cell__bd">
          <input
            id="knowledge-disease"
            v-model="diseaseInput"
            class="weui-input"
            name="diseaseCode"
            type="text"
            maxlength="64"
            aria-label="疾病编码"
            placeholder="留空表示不限疾病"
          />
        </div>
      </div>
      <div class="weui-cell">
        <div class="weui-cell__hd"><label class="weui-label" for="knowledge-state">状态筛选</label></div>
        <div class="weui-cell__bd">
          <select
            id="knowledge-state"
            v-model="selectedState"
            class="weui-select"
            name="state"
            aria-label="状态筛选"
          >
            <option value="">全部状态</option>
            <option value="DRAFT">DRAFT（草稿）</option>
            <option value="IN_REVIEW">IN_REVIEW（待审）</option>
            <option value="PUBLISHED">PUBLISHED（已发布）</option>
            <option value="SUPERSEDED">SUPERSEDED（已取代）</option>
            <option value="WITHDRAWN">WITHDRAWN（已撤回）</option>
          </select>
        </div>
        <div class="weui-cell__ft">
          <button type="submit" class="weui-btn weui-btn_mini weui-btn_primary">筛选</button>
        </div>
      </div>
    </form>

    <!-- 第二横区：新建文章入口（疾病编码 maxlength=64、aria-label、错误条、提交中禁用） -->
    <form class="weui-cells weui-cells_form knowledge-create" aria-label="新建文章" @submit.prevent="submitCreateArticle">
      <div class="weui-cell">
        <div class="weui-cell__hd"><label class="weui-label" for="knowledge-create-disease">疾病编码</label></div>
        <div class="weui-cell__bd">
          <input
            id="knowledge-create-disease"
            v-model="createDiseaseCode"
            class="weui-input"
            name="diseaseCode"
            type="text"
            maxlength="64"
            aria-label="新建文章疾病编码"
            placeholder="如 DENGUE"
            :disabled="creating"
          />
        </div>
        <div class="weui-cell__ft">
          <button
            type="submit"
            class="weui-btn weui-btn_mini weui-btn_primary"
            aria-label="新建文章"
            :disabled="creating"
          >{{ creating ? '创建中…' : '新建文章' }}</button>
        </div>
      </div>
      <p v-if="createError" class="knowledge-error" role="alert">{{ createError }}</p>
    </form>

    <!-- 左侧纵轴：每项可展开，仅显示条目自带公开元数据 -->
    <section class="knowledge-list" aria-label="文章版本条目">
      <article
        v-for="item in loadedItems"
        :key="item.id"
        class="weui-cells knowledge-item"
      >
        <div class="weui-cell">
          <div class="weui-cell__bd">
            <p class="knowledge-item__title">{{ item.title }}</p>
            <p class="knowledge-item__disease">疾病编码：{{ item.diseaseCode }}</p>
            <p class="knowledge-item__state">状态：{{ item.state }}</p>
          </div>
          <div class="weui-cell__ft">
            <button
              type="button"
              class="weui-btn weui-btn_mini weui-btn_primary"
              :aria-expanded="expanded[item.id] === true"
              :aria-controls="`knowledge-detail-${item.id}`"
              :aria-label="`${expanded[item.id] ? '收起' : '展开'} ${item.title} 版本详情`"
              @click="toggleItem(item.id)"
            >
              {{ expanded[item.id] ? '收起' : '展开详情' }}
            </button>
          </div>
        </div>
        <div
          v-if="expanded[item.id]"
          :id="`knowledge-detail-${item.id}`"
          class="knowledge-item__detail"
          :aria-label="`${item.title} 版本详情`"
        >
          <p class="knowledge-item__article-id">articleId：{{ item.articleId }}</p>
          <p class="knowledge-item__version">version：{{ item.version }}</p>
          <p class="knowledge-item__state">state：{{ item.state }}</p>
          <p class="knowledge-item__title">title：{{ item.title }}</p>
          <p class="knowledge-item__lock">lockVersion：{{ item.lockVersion }}</p>
          <p class="knowledge-item__updated">updatedAt：{{ item.updatedAt }}</p>
        </div>
      </article>

      <p v-if="!loading && loadedItems.length === 0" class="knowledge-empty" role="status">
        当前筛选条件下暂无文章版本。
      </p>
    </section>

    <nav class="weui-cells knowledge-pagination" aria-label="分页">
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

export type ArticleSummary = components['schemas']['AdminKnowledgeArticleSummary'];
export type ArticleListResponse = components['schemas']['AdminKnowledgeArticleListResponse'];
export type ArticleState = ArticleSummary['state'];
export type ListQueryState = ArticleState | '';

export const DEFAULT_LIMIT = 20;
export const MAX_LIMIT = 50;

/** True only for an unauthenticated response (401). */
export function isAuthError(status: number): boolean {
  return status === 401;
}

/** True only for a forbidden response (403). */
export function isForbidden(status: number): boolean {
  return status === 403;
}

/** True only for a bad cursor error (400 PAGINATION_CURSOR_INVALID). */
export function isInvalidCursor(status: number, code: string): boolean {
  return status === 400 && code === 'PAGINATION_CURSOR_INVALID';
}

/** True only for an existing article container conflict (409 ARTICLE_ALREADY_EXISTS). */
export function isArticleExistsConflict(status: number, code: string): boolean {
  return status === 409 && code === 'ARTICLE_ALREADY_EXISTS';
}

/** True only for a missing article/disease entry (404). */
export function isCreateNotFound(status: number): boolean {
  return status === 404;
}

/**
 * Classified failure message for creating an article; never changes local state.
 * 409 ARTICLE_ALREADY_EXISTS gets a dedicated message, 400/401/403/404 are classified.
 */
export function createErrorMessage(status: number, code: string, fallback: string): string {
  if (isArticleExistsConflict(status, code)) {
    return '该疾病文章已存在，请直接在列表中查看或新建草稿版本。';
  }
  if (isAuthError(status)) return '登录状态已失效，请重新登录后再试。';
  if (isForbidden(status)) return '无权限创建文章，请联系管理员。';
  if (isCreateNotFound(status)) return '疾病目录中不存在该疾病编码。';
  if (status === 400) return `请求无效（400）：${fallback}`;
  return fallback;
}

/** Editor route for a newly created article's v1 draft. */
export function draftVersionRoute(articleId: string, draftVersion: number): string {
  return `/knowledge/${encodeURIComponent(articleId)}/versions/${draftVersion}`;
}

/** Clamps any requested page size into 1..MAX_LIMIT; the default is DEFAULT_LIMIT. */
export function normalizeLimit(value: unknown): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) return DEFAULT_LIMIT;
  const floored = Math.floor(value);
  if (floored < 1) return DEFAULT_LIMIT;
  return Math.min(floored, MAX_LIMIT);
}

/** Blank inputs mean "no filter"; non-blank inputs are trimmed. */
export function normalizeFilter(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

/**
 * Validates the state filter. An empty string means "all states"; any other
 * value must be one of the contract's ArticleVersionState enum values.
 */
export function normalizeState(value: unknown): ArticleState | '' {
  if (value === null || value === undefined || value === '') return '';
  const allowed: readonly ArticleState[] = [
    'DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN',
  ];
  if (typeof value !== 'string' || !allowed.includes(value as ArticleState)) {
    throw new Error('文章状态无效。');
  }
  return value as ArticleState;
}

/**
 * Builds a new list from accumulated items plus one page, de-duplicating by
 * the record id while preserving order. Never mutates either input.
 */
export function appendPage(
  items: ArticleSummary[],
  page: ArticleListResponse,
): ArticleSummary[] {
  const seen = new Set(items.map((item) => item.id));
  const appended = page.items.filter((item) => {
    if (seen.has(item.id)) return false;
    seen.add(item.id);
    return true;
  });
  return [...items, ...appended];
}

/**
 * Projects a list entry to the public metadata shown in this view. Unknown
 * fields (in particular any non-public draft content) are never copied.
 */
export function publicMetadata(item: ArticleSummary): ArticleSummary {
  return {
    id: item.id,
    articleId: item.articleId,
    diseaseCode: item.diseaseCode,
    version: item.version,
    state: item.state,
    title: item.title,
    lockVersion: item.lockVersion,
    updatedAt: item.updatedAt,
  };
}
</script>

<script setup lang="ts">
import { computed, onActivated, onMounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import { buildCreateArticleBody, createArticle, listKnowledgeArticles } from '../admin/knowledgeClient';

const router = useRouter();
const diseaseInput = ref('');
const selectedState = ref<ListQueryState>('');
const appliedDisease = ref('');
const appliedState = ref<ListQueryState>('');
const loadedItems = ref<ArticleSummary[]>([]);
const cursors: string[] = [];
const cursor = ref<string | null>(null);
const nextCursor = ref<string | null>(null);
const pageIndex = ref(0);
const expanded = ref<Record<string, boolean>>({});
const loading = ref(false);
const pageError = ref('');
const blockingCode = ref('');
const createDiseaseCode = ref('');
const creating = ref(false);
const createError = ref('');

const hasNext = computed(() => nextCursor.value !== null);
const hasPrev = computed(() => pageIndex.value > 0);
const pageSize = normalizeLimit(DEFAULT_LIMIT);

function saveScroll(): void {
  try {
    sessionStorage.setItem('adminKnowledgeScrollY', String(window.scrollY));
  } catch {
    // Storage may be unavailable; scroll restoration is best-effort.
  }
}

function restoreScroll(): void {
  try {
    const raw = sessionStorage.getItem('adminKnowledgeScrollY');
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
  appliedDisease.value = normalizeFilter(diseaseInput.value);
  appliedState.value = normalizeState(selectedState.value);
  cursor.value = null;
  cursors.length = 0;
  pageIndex.value = 0;
  expanded.value = {};
  void loadList(true);
}

function prevPage(): void {
  if (!hasPrev.value) return;
  saveScroll();
  pageIndex.value -= 1;
  cursor.value = cursors[pageIndex.value] ?? null;
  void loadList(true);
}

function nextPage(): void {
  if (!hasNext.value || !nextCursor.value) return;
  saveScroll();
  cursors[pageIndex.value + 1] = nextCursor.value;
  pageIndex.value += 1;
  cursor.value = nextCursor.value;
  // Append the new page to the accumulated list; never clear already-loaded
  // items, otherwise two pages can never be concatenated in order.
  void loadList(false);
}

async function loadList(reset: boolean): Promise<void> {
  loading.value = true;
  pageError.value = '';
  blockingCode.value = '';
  if (reset) loadedItems.value = [];
  try {
    const state = appliedState.value === '' ? undefined : appliedState.value;
    const diseaseCode = appliedDisease.value === '' ? undefined : appliedDisease.value;
    const page = await listKnowledgeArticles({
      diseaseCode,
      state,
      cursor: cursor.value,
      limit: pageSize,
    });
    loadedItems.value = appendPage(
      loadedItems.value,
      { items: page.items.map(publicMetadata), nextCursor: page.nextCursor },
    );
    nextCursor.value = page.nextCursor;
  } catch (error: unknown) {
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
      pageError.value = '无权限查看文章版本列表。';
    } else {
      pageError.value = err.message ?? '加载文章版本列表失败，请稍后重试。';
    }
    nextCursor.value = null;
  } finally {
    loading.value = false;
  }
}

async function submitCreateArticle(): Promise<void> {
  if (creating.value) return;
  createError.value = '';
  let diseaseCode: string;
  try {
    // Validate with the step-1 body builder before any network request.
    diseaseCode = buildCreateArticleBody(createDiseaseCode.value).diseaseCode;
  } catch (error: unknown) {
    createError.value = (error as Error).message;
    return;
  }
  creating.value = true;
  try {
    const created = await createArticle(diseaseCode);
    // 201 returns the new article container and its v1 draft version.
    await router.push(draftVersionRoute(created.articleId, created.draftVersion));
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    const status = err.status ?? 0;
    createError.value = createErrorMessage(
      status,
      err.code ?? '',
      err.message ?? '创建文章失败，请稍后重试。',
    );
    if (isAuthError(status)) {
      // adminFetch already cleared the stale token; credentials are re-entered
      // at runtime on the login form, never stored in code or logs.
      await router.replace('/login');
    }
  } finally {
    creating.value = false;
  }
}

onMounted(() => {
  restoreScroll();
  void loadList(true);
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
.knowledge-primary,
.knowledge-filter {
  margin-bottom: 12px;
}
.knowledge-item {
  margin-bottom: 12px;
}
.knowledge-item__title,
.knowledge-item__disease,
.knowledge-item__state {
  margin: 4px 0;
}
.knowledge-focus-note {
  margin: 4px 0 0;
  font-size: 13px;
  color: #576b95;
}
.knowledge-item__detail {
  padding: 12px 16px;
}
.knowledge-item__detail p {
  margin: 4px 0;
}
.knowledge-error,
.knowledge-empty {
  margin: 12px 0;
}
.knowledge-pagination {
  margin-top: 12px;
}
</style>
