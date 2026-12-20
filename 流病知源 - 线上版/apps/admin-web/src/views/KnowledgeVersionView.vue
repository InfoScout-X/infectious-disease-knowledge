<template>
  <main class="admin-shell kv-shell">
    <h1 class="weui-cells__title">知识版本详情与草稿编辑</h1>

    <!-- 第一横区：常显状态、线上版本、锁版本与加载错误 -->
    <section class="weui-cells kv-primary" aria-label="版本概览">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <h2>版本详情</h2>
          <p class="kv-focus-note">
            publishedVersion 为空时明确标记「无线上版本」；已发布内容不可原地修改，撤回不会自动恢复旧版。
          </p>
        </div>
        <div class="weui-cell__ft">
          <button
            v-if="canCreateNewVersion"
            type="button"
            class="weui-btn weui-btn_mini weui-btn_primary"
            aria-label="新建草稿版本"
            :disabled="creatingVersion"
            @click="createNewVersion"
          >{{ creatingVersion ? '创建中…' : '新建草稿版本' }}</button>
          <button type="button" class="weui-btn weui-btn_mini weui-btn_default" aria-label="返回文章列表" @click="goBack()">返回列表</button>
        </div>
      </div>
      <p v-if="versionError" class="kv-error" role="alert">{{ versionError }}</p>
      <div v-if="detail" class="weui-cell kv-summary">
        <div class="weui-cell__bd">
          <p>articleId：{{ detail.articleId }}</p>
          <p>version：{{ detail.version }}</p>
          <p class="kv-state">state：{{ detail.state }}</p>
          <p class="kv-published">publishedVersion：{{ publishedLabel }}</p>
          <p class="kv-lock">lockVersion：{{ detail.lockVersion }}</p>
          <p class="kv-updated">updatedAt：{{ detail.updatedAt }}</p>
        </div>
      </div>
      <div v-if="loading" class="weui-cell" role="status">
        <div class="weui-cell__bd"><p>正在加载版本详情…</p></div>
      </div>
      <p v-if="loadError" class="kv-error" role="alert">{{ loadError }}</p>
    </section>

    <template v-if="detail">
      <p v-if="!editable" class="kv-readonly" role="status">
        当前状态 {{ detail.state }} 不可原地修改，已发布内容只读。
      </p>

      <!-- 第二横区：草稿编辑（内存态，不缓存草稿） -->
      <form v-if="editable" class="weui-cells weui-cells_form kv-editor" aria-label="草稿编辑" @submit.prevent="saveDraft">
        <div class="weui-cell">
          <div class="weui-cell__hd"><label class="weui-label" for="kv-title">标题</label></div>
          <div class="weui-cell__bd">
            <input
              id="kv-title"
              v-model="title"
              class="weui-input"
              name="title"
              type="text"
              maxlength="120"
              aria-label="标题"
              :disabled="saving"
            />
          </div>
        </div>
        <div class="weui-cell">
          <div class="weui-cell__hd"><label class="weui-label" for="kv-summary">摘要</label></div>
          <div class="weui-cell__bd">
            <textarea
              id="kv-summary"
              v-model="summary"
              class="weui-textarea"
              name="summary"
              maxlength="300"
              rows="3"
              aria-label="摘要"
              :disabled="saving"
            ></textarea>
          </div>
        </div>
        <div class="weui-cell">
          <div class="weui-cell__hd"><label class="weui-label" for="kv-change-note">变更说明</label></div>
          <div class="weui-cell__bd">
            <input
              id="kv-change-note"
              v-model="changeNote"
              class="weui-input"
              name="changeNote"
              type="text"
              maxlength="300"
              aria-label="变更说明"
              :disabled="saving"
            />
          </div>
        </div>
        <div class="weui-cell">
          <div class="weui-cell__bd">
            <button type="submit" class="weui-btn weui-btn_primary" :disabled="saving || submitting">保存草稿</button>
          </div>
        </div>
      </form>
      <p v-if="saveError" class="kv-error" role="alert">{{ saveError }}</p>

      <!-- 正文分节：按需展开，编辑章节标题与正文，引用随节展示 -->
      <section class="kv-sections" aria-label="正文分节">
        <h3>正文分节</h3>
        <article v-for="section in draftSections" :key="section.key" class="weui-cells kv-section">
          <div class="weui-cell">
            <div class="weui-cell__bd">
              <p class="kv-section__title">{{ section.order }}. {{ section.title }}（{{ section.key }}）</p>
            </div>
            <div class="weui-cell__ft">
              <button
                type="button"
                class="weui-btn weui-btn_mini weui-btn_primary"
                :aria-expanded="expanded['section-' + section.key] === true"
                :aria-controls="`kv-section-body-${section.key}`"
                :aria-label="`${expanded['section-' + section.key] ? '收起' : '展开'} ${section.title} 正文与引用`"
                @click="toggleExpanded('section-' + section.key)"
              >{{ expanded['section-' + section.key] ? '收起' : '展开正文' }}</button>
            </div>
          </div>
          <div
            v-if="expanded['section-' + section.key]"
            :id="`kv-section-body-${section.key}`"
            class="kv-section__body"
            :aria-label="`${section.title} 正文与引用`"
          >
            <div class="weui-cell">
              <div class="weui-cell__bd">
                <label class="weui-label" :for="`kv-section-title-${section.key}`">章节标题</label>
                <input
                  :id="`kv-section-title-${section.key}`"
                  v-model="section.title"
                  class="weui-input"
                  type="text"
                  :aria-label="`${section.key} 章节标题`"
                  :disabled="!editable || saving"
                />
              </div>
            </div>
            <div class="weui-cell">
              <div class="weui-cell__bd">
                <label class="weui-label" :for="`kv-section-content-${section.key}`">章节正文</label>
                <textarea
                  :id="`kv-section-content-${section.key}`"
                  v-model="section.contentMd"
                  class="weui-textarea"
                  rows="4"
                  :aria-label="`${section.key} 章节正文`"
                  :disabled="!editable || saving"
                ></textarea>
              </div>
            </div>
            <div class="kv-citations" :aria-label="`${section.title} 引用`">
              <h4>引用</h4>
              <p v-if="section.citations.length === 0">暂无引用</p>
              <ul v-else>
                <li v-for="(citation, index) in section.citations" :key="`${section.key}-cite-${index}`">
                  <span>{{ citation.title }}（{{ citation.publisher }}）</span>
                  <a v-if="isHttpsUrl(citation.url)" :href="citation.url" target="_blank" rel="noopener noreferrer">查看出处</a>
                  <span v-else>{{ citation.url }}</span>
                </li>
              </ul>
            </div>
          </div>
        </article>
        <p v-if="draftSections.length === 0" class="kv-empty" role="status">暂无正文分节。</p>
      </section>

      <!-- 历史时间线：按契约排序展示，引用随事件展示 -->
      <section class="kv-timeline" aria-label="历史时间线">
        <h3>历史时间线</h3>
        <article v-for="event in displayTimeline" :key="event.id" class="weui-cells kv-timeline__item">
          <div class="weui-cell">
            <div class="weui-cell__bd">
              <p class="kv-timeline__date">{{ formatTimelineDate(event) }}：{{ event.title }}</p>
            </div>
            <div class="weui-cell__ft">
              <button
                type="button"
                class="weui-btn weui-btn_mini weui-btn_default"
                :aria-expanded="expanded['timeline-' + event.id] === true"
                :aria-controls="`kv-timeline-body-${event.id}`"
                :aria-label="`${expanded['timeline-' + event.id] ? '收起' : '展开'} ${event.title} 时间线详情`"
                @click="toggleExpanded('timeline-' + event.id)"
              >{{ expanded['timeline-' + event.id] ? '收起' : '展开详情' }}</button>
            </div>
          </div>
          <div
            v-if="expanded['timeline-' + event.id]"
            :id="`kv-timeline-body-${event.id}`"
            class="kv-timeline__body"
            :aria-label="`${event.title} 时间线详情`"
          >
            <p>描述：{{ event.description }}</p>
            <p>意义：{{ event.significance }}</p>
            <div class="kv-citations" :aria-label="`${event.title} 引用`">
              <h4>引用</h4>
              <p v-if="event.citations.length === 0">暂无引用</p>
              <ul v-else>
                <li v-for="(citation, index) in event.citations" :key="`${event.id}-cite-${index}`">
                  <span>{{ citation.title }}（{{ citation.publisher }}）</span>
                  <a v-if="isHttpsUrl(citation.url)" :href="citation.url" target="_blank" rel="noopener noreferrer">查看出处</a>
                  <span v-else>{{ citation.url }}</span>
                </li>
              </ul>
            </div>
          </div>
        </article>
        <p v-if="displayTimeline.length === 0" class="kv-empty" role="status">暂无历史时间线。</p>
      </section>

      <!-- 状态流转入口 -->
      <section class="weui-cells kv-transitions" aria-label="版本状态流转">
        <div class="weui-cell">
          <div class="weui-cell__bd">
            <p v-if="allowed.length === 0">当前状态 {{ detail.state }} 无可用状态流转。</p>
            <button
              v-else
              type="button"
              class="weui-btn weui-btn_mini weui-btn_primary"
              aria-label="打开发起状态流转面板"
              @click="openPanel($event)"
            >状态流转</button>
          </div>
        </div>
      </section>
    </template>

    <!-- 状态流转面板：二次确认，高风险动作显示影响范围，勾选框禁止预勾 -->
    <div v-if="panelOpen && detail" class="kv-panel-backdrop" @click.self="closePanel()">
      <section
        ref="panelRef"
        class="weui-cells weui-cells_form kv-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="kv-panel-title"
        @keydown.esc="closePanel()"
      >
        <div class="weui-cell">
          <div class="weui-cell__bd">
            <h2 id="kv-panel-title">版本状态流转</h2>
            <p class="kv-panel__context">{{ detail.articleId }} / v{{ detail.version }} / 当前 {{ detail.state }}</p>
          </div>
          <div class="weui-cell__ft">
            <button type="button" class="weui-btn weui-btn_mini weui-btn_default" aria-label="关闭流转面板" @click="closePanel()">关闭</button>
          </div>
        </div>

        <p v-if="panelError" class="kv-error" role="alert">{{ panelError }}</p>

        <div class="weui-cell">
          <div class="weui-cell__bd">
            <label class="weui-label" for="kv-action">流转动作</label>
            <select id="kv-action" v-model="selectedAction" class="weui-select" aria-label="流转动作" :disabled="submitting">
              <option value="SUBMIT_REVIEW" :disabled="!allowed.includes('SUBMIT_REVIEW')">SUBMIT_REVIEW（提交审核）</option>
              <option value="REQUEST_CHANGES" :disabled="!allowed.includes('REQUEST_CHANGES')">REQUEST_CHANGES（退回修改）</option>
              <option value="PUBLISH" :disabled="!allowed.includes('PUBLISH')">PUBLISH（发布）</option>
              <option value="WITHDRAW" :disabled="!allowed.includes('WITHDRAW')">WITHDRAW（撤回）</option>
            </select>
          </div>
        </div>

        <div class="weui-cell">
          <div class="weui-cell__bd">
            <label class="weui-label" for="kv-note">流转说明（REQUEST_CHANGES/WITHDRAW 必填）</label>
            <textarea
              id="kv-note"
              v-model="note"
              class="weui-textarea"
              maxlength="300"
              rows="3"
              aria-label="流转说明"
              :disabled="submitting"
            ></textarea>
          </div>
        </div>

        <div v-if="pendingAction" class="weui-cell kv-confirm" role="alertdialog" aria-labelledby="kv-confirm-title">
          <div class="weui-cell__bd">
            <p id="kv-confirm-title">二次确认：{{ pendingAction }}（{{ pendingRiskLabel }}）</p>
            <p class="kv-confirm__impact">影响范围：{{ pendingImpact }}</p>
            <p class="kv-confirm__note">流转说明：{{ note.trim() || '无' }}</p>
            <label class="weui-label" for="kv-confirm-check">我已核对影响范围并授权本次操作</label>
            <input id="kv-confirm-check" ref="confirmCheckRef" v-model="confirmChecked" type="checkbox" :checked="false" />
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
            >提交流转</button>
            <template v-else>
              <button type="button" class="weui-btn weui-btn_warn" :disabled="!confirmChecked || submitting" @click="confirmTransition">确认执行</button>
              <button type="button" class="weui-btn weui-btn_default" :disabled="submitting" @click="cancelTransition">取消</button>
            </template>
          </div>
        </div>
      </section>
    </div>
  </main>
</template>

<script lang="ts">
// Pure helpers live in the normal (non-setup) script block so they can be
// imported/tested in isolation. No Vue, storage or network dependency here.
import type { components } from '@liubing/contracts';

export type VersionDetail = components['schemas']['AdminKnowledgeVersionDetail'];
export type VersionState = VersionDetail['state'];
export type TransitionAction = components['schemas']['AdminKnowledgeTransitionRequest']['action'];
export type ArticleSection = components['schemas']['ArticleSection'];
export type TimelineEvent = components['schemas']['TimelineEvent'];

export const NOTE_MAX = 300;

/** True only for an unauthenticated response (401). */
export function isAuthError(status: number): boolean {
  return status === 401;
}

/** True only for a forbidden response (403). */
export function isForbidden(status: number): boolean {
  return status === 403;
}

/** True only for a validation error (400). */
export function isBadRequest(status: number): boolean {
  return status === 400;
}

/** True only for an optimistic lock / state conflict (409). */
export function isConflict(status: number): boolean {
  return status === 409;
}

/** True only for a missing article version (404). */
export function isNotFound(status: number): boolean {
  return status === 404;
}

/** PUBLISH and WITHDRAW affect public content and need explicit confirmation. */
export function isHighRiskAction(action: TransitionAction | null | undefined): boolean {
  return action === 'PUBLISH' || action === 'WITHDRAW';
}

/** Allowed transitions per state, mirroring the contract state machine (§8.1). */
export function allowedActions(state: VersionState): TransitionAction[] {
  switch (state) {
    case 'DRAFT': return ['SUBMIT_REVIEW'];
    case 'IN_REVIEW': return ['REQUEST_CHANGES', 'PUBLISH'];
    case 'PUBLISHED': return ['WITHDRAW'];
    default: return [];
  }
}

/** Only unpublished draft/review versions may be edited in place. */
export function isEditableState(state: VersionState): boolean {
  return state === 'DRAFT' || state === 'IN_REVIEW';
}

/** Terminal states allow creating a new draft version from the published copy. */
export function isTerminalState(state: VersionState): boolean {
  return state === 'PUBLISHED' || state === 'SUPERSEDED' || state === 'WITHDRAWN';
}

/**
 * Classified failure message for creating a new draft version; never changes
 * the currently loaded detail. 409 INVALID_STATE_TRANSITION means a draft
 * already exists.
 */
export function createVersionErrorMessage(status: number, code: string, fallback: string): string {
  if (isConflict(status) && code === 'INVALID_STATE_TRANSITION') {
    return '该文章已存在未发布草稿，请先处理现有草稿后再新建版本，本地状态未改变。';
  }
  if (isConflict(status)) return '版本冲突：内容已被他人更新，请重新加载后再试，本地状态未改变。';
  if (isForbidden(status)) return '无权限新建草稿版本，本地状态未改变。';
  if (isNotFound(status)) return '文章不存在或已被删除，本地状态未改变。';
  if (isBadRequest(status)) return `请求无效（400）：${fallback} 本地状态未改变。`;
  if (isAuthError(status)) return '登录状态已失效，请重新登录后再试，本地状态未改变。';
  return fallback;
}

/** Explicitly marks a null/absent published version as "无线上版本". */
export function publishedVersionLabel(publishedVersion: number | null | undefined): string {
  return publishedVersion === null || publishedVersion === undefined
    ? '无线上版本'
    : `v${publishedVersion}`;
}

/** Only https citation URLs are rendered as clickable links. */
export function isHttpsUrl(value: unknown): boolean {
  return typeof value === 'string' && value.startsWith('https://');
}

/** Formats a timeline event date per the content contract (§4.3). */
export function formatTimelineDate(event: Pick<TimelineEvent, 'year' | 'month' | 'day' | 'datePrecision'>): string {
  const yearText = event.year < 0 ? `公元前 ${Math.abs(event.year)} 年` : `${event.year} 年`;
  const prefix = event.datePrecision === 'APPROX' ? '约 ' : '';
  if (event.datePrecision === 'DAY' && event.month !== null && event.day !== null) {
    return `${prefix}${yearText} ${event.month} 月 ${event.day} 日`;
  }
  if (event.datePrecision === 'MONTH' && event.month !== null) {
    return `${prefix}${yearText} ${event.month} 月`;
  }
  return `${prefix}${yearText}`;
}

/** Sorts timeline events by (year, month ?? 0, day ?? 0, id ASC) without mutating. */
export function sortTimeline(events: readonly TimelineEvent[]): TimelineEvent[] {
  return [...events].sort((a, b) =>
    a.year - b.year
    || (a.month ?? 0) - (b.month ?? 0)
    || (a.day ?? 0) - (b.day ?? 0)
    || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));
}

/** Classified failure message for save/transition; never changes local state. */
export function operationErrorMessage(status: number, fallback: string): string {
  if (isConflict(status)) return '版本冲突：内容已被他人更新，请重新加载后再试，本地状态未改变。';
  if (isForbidden(status)) return '无权限执行该操作，本地状态未改变。';
  if (isBadRequest(status)) return `请求无效（400）：${fallback} 本地状态未改变。`;
  if (isAuthError(status)) return '登录状态已失效，请重新登录后再试，本地状态未改变。';
  return fallback;
}

/** Classified failure message for the initial GET detail request. */
export function loadErrorMessage(status: number, fallback: string): string {
  if (isAuthError(status)) return '登录状态已失效，请重新登录。';
  if (isForbidden(status)) return '无权限查看该版本详情。';
  if (isNotFound(status)) return '版本不存在或已被删除。';
  if (isBadRequest(status)) return `请求无效（400）：${fallback}`;
  return fallback;
}

/** Human-readable impact scope shown before confirming a transition. */
export function impactScope(
  action: TransitionAction,
  detail: Pick<VersionDetail, 'version' | 'title' | 'publishedVersion'>,
): string {
  const base = `文章版本 ${detail.version}《${detail.title}》`;
  if (action === 'PUBLISH') {
    const previous = detail.publishedVersion === null || detail.publishedVersion === undefined
      ? '当前无线上版本'
      : `当前线上版本 v${detail.publishedVersion} 将被取代`;
    return `${base}将发布为线上版本，${previous}，读者将立即看到新内容，检索索引同步更新。`;
  }
  if (action === 'WITHDRAW') {
    return `${base}将从线上撤回，读者无法再查看该内容，且不会自动恢复旧版，检索索引同步停用。`;
  }
  if (action === 'REQUEST_CHANGES') {
    return `${base}将退回 DRAFT 草稿状态，编辑需按说明修改后重新提交审核。`;
  }
  return `${base}将提交审核（IN_REVIEW），审核人可核验后发布或要求修改。`;
}
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import {
  buildTransitionPayload,
  buildUpdateDraftPayload,
  createKnowledgeVersion,
  getArticleVersion,
  saveArticleDraft,
  transitionArticleVersion,
} from '../admin/knowledgeClient';
import type {
  AdminKnowledgeTransitionRequest,
  AdminKnowledgeTransitionResponse,
  AdminUpdateDraftRequest,
  ArticleContent,
} from '../admin/knowledgeClient';

const route = useRoute();
const router = useRouter();

const articleId = computed(() => String(route.params.articleId ?? ''));
const versionNo = computed(() => Number(route.params.version));

const detail = ref<VersionDetail | null>(null);
const loading = ref(false);
const loadError = ref('');
const title = ref('');
const summary = ref('');
const changeNote = ref('');
const draftSections = ref<ArticleSection[]>([]);
const saving = ref(false);
const saveError = ref('');
const creatingVersion = ref(false);
const versionError = ref('');
const expanded = ref<Record<string, boolean>>({});

const panelOpen = ref(false);
const panelRef = ref<HTMLElement | null>(null);
const confirmCheckRef = ref<HTMLInputElement | null>(null);
const selectedAction = ref<TransitionAction>('SUBMIT_REVIEW');
const note = ref('');
const pendingAction = ref<TransitionAction | null>(null);
const confirmChecked = ref(false);
const submitting = ref(false);
const panelError = ref('');
const lastFocused = ref<HTMLElement | null>(null);

const editable = computed(() => {
  const current = detail.value;
  return current !== null && isEditableState(current.state);
});
const allowed = computed<TransitionAction[]>(() => {
  const current = detail.value;
  return current ? allowedActions(current.state) : [];
});
const displayTimeline = computed<TimelineEvent[]>(() => {
  const current = detail.value;
  return current ? sortTimeline(current.content.timeline) : [];
});
const publishedLabel = computed(() => publishedVersionLabel(detail.value?.publishedVersion));
const canCreateNewVersion = computed(() => {
  const current = detail.value;
  return current !== null && isTerminalState(current.state);
});
const pendingRiskLabel = computed(() => (isHighRiskAction(pendingAction.value) ? '高风险动作' : '常规动作'));
const pendingImpact = computed(() => {
  const action = pendingAction.value;
  const current = detail.value;
  return action && current ? impactScope(action, current) : '';
});

function goBack(): void {
  void router.replace('/knowledge');
}

function toggleExpanded(key: string): void {
  const current = expanded.value[key] === true;
  expanded.value = { ...expanded.value, [key]: !current };
}

function resetDraft(loaded: VersionDetail): void {
  title.value = loaded.title;
  summary.value = loaded.summary;
  changeNote.value = loaded.changeNote;
  draftSections.value = loaded.content.sections.map((section) => ({
    ...section,
    citations: (section.citations ?? []).map((citation) => ({ ...citation })),
  }));
}

function buildDraftContent(): ArticleContent {
  const current = detail.value;
  return {
    schemaVersion: 1,
    sections: draftSections.value.map((section) => ({
      key: section.key,
      title: section.title,
      contentMd: section.contentMd,
      order: section.order,
      citations: section.citations,
    })),
    timeline: current ? current.content.timeline : [],
  };
}

async function loadDetail(): Promise<void> {
  loading.value = true;
  loadError.value = '';
  try {
    const loaded = await getArticleVersion(articleId.value, versionNo.value);
    detail.value = loaded;
    resetDraft(loaded);
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    const status = err.status ?? 0;
    loadError.value = loadErrorMessage(status, err.message ?? '加载版本详情失败，请稍后重试。');
    if (isAuthError(status)) {
      // adminFetch already cleared the stale token; credentials are re-entered
      // at runtime on the login form, never stored in code or logs.
      await router.replace('/login');
    }
  } finally {
    loading.value = false;
  }
}

async function saveDraft(): Promise<void> {
  const current = detail.value;
  if (!current || saving.value || submitting.value) return;
  saveError.value = '';
  let payload: AdminUpdateDraftRequest;
  try {
    payload = buildUpdateDraftPayload(current, {
      title: title.value,
      summary: summary.value,
      content: buildDraftContent(),
      changeNote: changeNote.value,
    });
  } catch (error: unknown) {
    saveError.value = (error as Error).message;
    return;
  }
  saving.value = true;
  try {
    const updated = await saveArticleDraft(current.articleId, current.version, payload);
    detail.value = updated;
    resetDraft(updated);
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    const status = err.status ?? 0;
    // Failure never rewrites the loaded detail or the local draft inputs.
    saveError.value = operationErrorMessage(status, err.message ?? '保存草稿失败，请稍后重试。');
    if (isAuthError(status)) {
      await router.replace('/login');
    }
  } finally {
    saving.value = false;
  }
}

async function createNewVersion(): Promise<void> {
  const current = detail.value;
  if (!current || creatingVersion.value || !isTerminalState(current.state)) return;
  versionError.value = '';
  creatingVersion.value = true;
  try {
    const created = await createKnowledgeVersion(current.articleId);
    // The server returns the new DRAFT version detail; navigate to its editor
    // route. Nothing is cached and no authorization is pre-checked.
    await router.push(`/knowledge/${encodeURIComponent(created.articleId)}/versions/${created.version}`);
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    const status = err.status ?? 0;
    // Failure keeps the currently loaded detail unchanged.
    versionError.value = createVersionErrorMessage(
      status,
      err.code ?? '',
      err.message ?? '新建草稿版本失败，请稍后重试。',
    );
    if (isAuthError(status)) {
      await router.replace('/login');
    }
  } finally {
    creatingVersion.value = false;
  }
}

function resetPanel(): void {
  selectedAction.value = 'SUBMIT_REVIEW';
  note.value = '';
  pendingAction.value = null;
  confirmChecked.value = false;
  submitting.value = false;
  panelError.value = '';
}

function openPanel(event?: Event): void {
  const current = detail.value;
  if (!current) return;
  const actions = allowedActions(current.state);
  if (actions.length === 0) return;
  lastFocused.value = (event?.currentTarget as HTMLElement | null) ?? null;
  resetPanel();
  selectedAction.value = actions[0];
  panelOpen.value = true;
  void nextTick(() => {
    const first = panelRef.value?.querySelector<HTMLElement>('select, input, textarea, button');
    first?.focus();
  });
}

// Template handlers invoke this as `closePanel()` (explicit call) so Vue wraps
// them in `() => closePanel()` and does not forward the DOM event into the
// boolean `force` parameter (vue-tsc type error TS2345).
function closePanel(force = false): void {
  // Never let Esc/backdrop interrupt an in-flight request; the successful
  // transition path passes force=true after the server confirms the change.
  if (submitting.value && !force) return;
  panelOpen.value = false;
  resetPanel();
  const target = lastFocused.value;
  lastFocused.value = null;
  void nextTick(() => target?.focus());
}

function requestTransition(): void {
  panelError.value = '';
  const current = detail.value;
  if (!current) return;
  const action = selectedAction.value;
  try {
    // Validate before requesting confirmation so an invalid draft never reaches
    // the risky-action step or the network.
    buildTransitionPayload({ action, lockVersion: current.lockVersion, note: note.value });
  } catch (error: unknown) {
    panelError.value = (error as Error).message;
    return;
  }
  pendingAction.value = action;
  confirmChecked.value = false;
  void nextTick(() => confirmCheckRef.value?.focus());
}

function cancelTransition(): void {
  pendingAction.value = null;
  confirmChecked.value = false;
  panelError.value = '';
}

function applyTransitionResponse(response: AdminKnowledgeTransitionResponse): void {
  const current = detail.value;
  if (!current) return;
  detail.value = {
    ...current,
    state: response.state,
    publishedVersion: response.articlePublishedVersion ?? null,
    // Every transition increments lock_version (§8.1); the response omits it.
    lockVersion: current.lockVersion + 1,
  };
}

async function confirmTransition(): Promise<void> {
  const current = detail.value;
  const action = pendingAction.value;
  if (!current || !action || !confirmChecked.value || submitting.value) return;
  let payload: AdminKnowledgeTransitionRequest;
  try {
    payload = buildTransitionPayload({ action, lockVersion: current.lockVersion, note: note.value });
  } catch (error: unknown) {
    panelError.value = (error as Error).message;
    return;
  }
  submitting.value = true;
  panelError.value = '';
  try {
    const response = await transitionArticleVersion(current.articleId, current.version, payload);
    applyTransitionResponse(response);
    closePanel(true);
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    const status = err.status ?? 0;
    // Failure keeps detail, pending action and confirmation state unchanged.
    panelError.value = operationErrorMessage(status, err.message ?? '状态流转失败，请稍后重试。');
    if (isAuthError(status)) {
      await router.replace('/login');
    }
  } finally {
    submitting.value = false;
  }
}

function onPanelKeydown(event: KeyboardEvent): void {
  if (event.key === 'Escape' && panelOpen.value) {
    event.preventDefault();
    closePanel();
  }
}

onMounted(() => {
  window.addEventListener('keydown', onPanelKeydown);
  void loadDetail();
});
onUnmounted(() => window.removeEventListener('keydown', onPanelKeydown));
</script>

<style scoped>
.admin-shell {
  max-width: 1200px;
  margin: 24px auto;
  padding: 0 16px;
}
.kv-primary,
.kv-editor {
  margin-bottom: 12px;
}
.kv-focus-note {
  margin: 4px 0 0;
  font-size: 13px;
  color: #576b95;
}
.kv-summary p,
.kv-readonly,
.kv-error,
.kv-empty {
  margin: 4px 0;
}
.kv-readonly {
  color: #b26a00;
}
.kv-section,
.kv-timeline__item {
  margin-bottom: 12px;
}
.kv-section__body,
.kv-timeline__body {
  padding: 12px 16px;
}
.kv-section__title,
.kv-timeline__date {
  margin: 4px 0;
}
.kv-citations h4 {
  margin: 8px 0 4px;
}
.kv-citations ul {
  margin: 0;
  padding-left: 18px;
}
.kv-citations a {
  margin-left: 8px;
}
.kv-transitions {
  margin-top: 12px;
}
.kv-panel-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.4);
}
.kv-panel {
  width: min(560px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}
.kv-panel__context {
  margin: 4px 0 0;
  color: #888;
}
.kv-panel .weui-cell {
  align-items: flex-start;
}
.kv-confirm {
  background: #fff4f4;
}
.kv-confirm__impact,
.kv-confirm__note {
  margin: 4px 0;
}
@media (max-width: 640px) {
  .kv-panel-backdrop {
    padding: 8px;
  }
}
</style>
