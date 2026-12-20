<template>
  <main class="admin-shell sr-shell">
    <h1 class="weui-cells__title">手动采集触发</h1>

    <!-- 第一横区：常显来源 ID、幂等键输入与触发按钮 -->
    <section class="weui-cells sr-primary" aria-label="手动采集触发">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <h2>触发一次来源采集</h2>
          <p class="sr-focus-note">来源 ID 最长 64；幂等键为 16–64 位字母、数字、下划线或连字符。</p>
        </div>
      </div>
      <form class="weui-cells weui-cells_form sr-form" aria-label="采集触发表单" @submit.prevent="requestTrigger($event)">
        <div class="weui-cell">
          <div class="weui-cell__hd"><label class="weui-label" for="sr-source-id">来源 ID</label></div>
          <div class="weui-cell__bd">
            <input
              id="sr-source-id"
              v-model="sourceId"
              class="weui-input"
              name="sourceId"
              type="text"
              maxlength="64"
              aria-label="采集来源 ID"
              placeholder="如 src-1"
              :disabled="submitting"
            />
          </div>
        </div>
        <div class="weui-cell">
          <div class="weui-cell__hd"><label class="weui-label" for="sr-idempotency-key">幂等键</label></div>
          <div class="weui-cell__bd">
            <input
              id="sr-idempotency-key"
              v-model="idempotencyKey"
              class="weui-input"
              name="idempotencyKey"
              type="text"
              maxlength="64"
              aria-label="幂等键"
              placeholder="16–64 位字母、数字、下划线或连字符"
              :disabled="submitting"
            />
          </div>
          <div class="weui-cell__ft">
            <button
              type="submit"
              class="weui-btn weui-btn_mini weui-btn_primary"
              aria-label="触发采集"
              :disabled="submitting"
            >{{ submitting ? '触发中…' : '触发采集' }}</button>
          </div>
        </div>
      </form>
      <p v-if="triggerError" class="sr-error" role="alert">{{ triggerError }}</p>
    </section>

    <!-- 第二横区：核验重点与 ADMIN 权限说明（仅提示，角色由后端鉴权） -->
    <section class="weui-cells sr-secondary" aria-label="核验重点与权限说明">
      <div class="weui-cell">
        <div class="weui-cell__bd">
          <h2>核验重点与权限说明</h2>
          <p class="sr-verify-focus">核验重点：确认来源 ID 与幂等键无误；同一来源运行中会被拒绝，同键重放返回原运行，不同幂等键不会重复抓取。</p>
          <p class="sr-permission-note">权限说明：手动触发采集仅限 ADMIN，角色与权限由后端鉴权；前端提示仅作说明，不放宽范围，也不预判授权结果。</p>
        </div>
      </div>
    </section>

    <!-- 第三横区：本轮触发记录（内存态，仅 runId/sourceCode/status，不缓存健康数据） -->
    <section class="weui-cells sr-records" aria-label="本轮触发记录">
      <div class="weui-cell">
        <div class="weui-cell__bd"><h2>本轮触发记录</h2></div>
        <div class="weui-cell__ft">{{ records.length }} 条</div>
      </div>
      <article v-for="record in records" :key="record.runId" class="weui-cells sr-record">
        <div class="weui-cell">
          <div class="weui-cell__bd">
            <p class="sr-record__run-id">runId：{{ record.runId }}</p>
            <p class="sr-record__source">sourceCode：{{ record.sourceCode }}</p>
            <p class="sr-record__status">status：{{ record.status }}（{{ runStatusLabel(record.status) }}）</p>
          </div>
        </div>
      </article>
      <p v-if="records.length === 0" class="sr-empty" role="status">本轮尚未触发采集。</p>
    </section>

    <!-- 高风险触发二次确认面板：影响范围、勾选框不预勾、Esc 关闭并归还焦点 -->
    <div v-if="panelOpen" class="sr-panel-backdrop" @click.self="closePanel()">
      <section
        class="weui-cells weui-cells_form sr-panel"
        role="dialog"
        aria-modal="true"
        aria-labelledby="sr-panel-title"
        @keydown.esc="closePanel()"
      >
        <div class="weui-cell">
          <div class="weui-cell__bd">
            <h2 id="sr-panel-title">确认手动触发采集</h2>
            <p class="sr-panel__context">来源 ID：{{ pendingSourceId }}</p>
            <p class="sr-panel__context">幂等键：{{ pendingKey }}</p>
          </div>
          <div class="weui-cell__ft">
            <button type="button" class="weui-btn weui-btn_mini weui-btn_default" aria-label="关闭确认面板" @click="closePanel()">关闭</button>
          </div>
        </div>

        <p v-if="panelError" class="sr-error" role="alert">{{ panelError }}</p>

        <div class="weui-cell sr-confirm" role="alertdialog" aria-labelledby="sr-confirm-title">
          <div class="weui-cell__bd">
            <p id="sr-confirm-title">二次确认：高风险操作</p>
            <p class="sr-confirm__impact">影响范围：{{ pendingImpact }}</p>
            <label class="weui-label" for="sr-confirm-check">我已核对来源与幂等键并授权本次触发</label>
            <input id="sr-confirm-check" ref="confirmCheckRef" v-model="confirmChecked" type="checkbox" :checked="false" />
          </div>
        </div>

        <div class="weui-cell">
          <div class="weui-cell__bd">
            <button
              type="button"
              class="weui-btn weui-btn_warn"
              aria-label="确认触发采集"
              :disabled="!confirmChecked || submitting"
              @click="confirmTrigger"
            >{{ submitting ? '触发中…' : '确认触发' }}</button>
            <button type="button" class="weui-btn weui-btn_default" aria-label="取消触发" :disabled="submitting" @click="cancelTrigger">取消</button>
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

export type SourceRunResponse = components['schemas']['SourceRunResponse'];
export type SourceRunStatus = SourceRunResponse['status'];

/** Human-readable impact scope shown before confirming a manual source run. */
export function triggerImpactScope(sourceId: string): string {
  const id = typeof sourceId === 'string' ? sourceId.trim() : '';
  const target = id === '' ? '所选来源' : `来源 ${id} `;
  return `将立即为${target}创建一轮采集运行，抓取并入库原始文档、更新抓取游标，并触发后续解析与翻译任务；不会自动发布公开动态，所有内容仍需人工审核。`;
}

/**
 * Projects a trigger response to the three fields kept in memory and upserts
 * by runId so a same-key replay updates the existing record instead of
 * duplicating it. Never stores health data or persists to storage.
 */
export function upsertRunRecord(
  records: readonly SourceRunResponse[],
  response: SourceRunResponse,
): SourceRunResponse[] {
  const next: SourceRunResponse = {
    runId: response.runId,
    sourceCode: response.sourceCode,
    status: response.status,
  };
  const existing = records.findIndex((record) => record.runId === next.runId);
  if (existing === -1) return [next, ...records];
  return records.map((record, index) => (index === existing ? next : record));
}
</script>

<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref } from 'vue';
import { useRouter } from 'vue-router';
import {
  isAuthError,
  isBadRequest,
  isForbidden,
  isKeyReused,
  isSourceLocked,
  isSourceNotFound,
  normalizeIdempotencyKey,
  runStatusLabel,
  sourceRunPath,
  triggerSourceRun,
} from '../admin/sourceClient';

const router = useRouter();

const sourceId = ref('');
const idempotencyKey = ref('');
const records = ref<SourceRunResponse[]>([]);
const triggerError = ref('');
const panelOpen = ref(false);
const panelError = ref('');
const confirmChecked = ref(false);
const submitting = ref(false);
const confirmCheckRef = ref<HTMLInputElement | null>(null);
const lastFocused = ref<HTMLElement | null>(null);
const pendingSourceId = ref('');
const pendingKey = ref('');

const pendingImpact = computed(() => triggerImpactScope(pendingSourceId.value));

/** Classified failure message; never mutates the local records list. */
function triggerErrorMessage(status: number, code: string, fallback: string): string {
  if (isSourceLocked(status, code)) {
    return '该来源已有运行中的采集任务（409 SOURCE_LOCKED），请稍后重试，本地记录未改变。';
  }
  if (isKeyReused(status, code)) {
    return '幂等键已用于其他触发请求（409 IDEMPOTENCY_KEY_REUSED），请更换新的幂等键后重试，本地记录未改变。';
  }
  if (status === 409) {
    return `触发冲突（409）：${fallback} 本地记录未改变。`;
  }
  if (isSourceNotFound(status, code) || status === 404) {
    return '采集来源不存在或已停用（404 SOURCE_NOT_FOUND），本地记录未改变。';
  }
  if (isForbidden(status)) return '无权限手动触发采集（仅 ADMIN），本地记录未改变。';
  if (isBadRequest(status)) return `请求无效（400）：${fallback} 本地记录未改变。`;
  if (isAuthError(status)) return '登录状态已失效，请重新登录后再试，本地记录未改变。';
  return fallback;
}

function requestTrigger(event?: Event): void {
  triggerError.value = '';
  panelError.value = '';
  try {
    // Validate source id and idempotency key with the step-2 helpers before
    // opening the confirmation panel or issuing any request.
    const id = sourceId.value.trim();
    sourceRunPath(id);
    const key = normalizeIdempotencyKey(idempotencyKey.value);
    pendingSourceId.value = id;
    pendingKey.value = key;
  } catch (error: unknown) {
    triggerError.value = (error as Error).message;
    return;
  }
  lastFocused.value = ((event as SubmitEvent | undefined)?.submitter as HTMLElement | null)
    ?? ((event?.currentTarget as HTMLElement | null) ?? null);
  confirmChecked.value = false;
  panelOpen.value = true;
  void nextTick(() => confirmCheckRef.value?.focus());
}

// Template handlers invoke this as `closePanel()` (explicit call) so Vue wraps
// them in `() => closePanel()` and does not forward the DOM event into the
// boolean `force` parameter (vue-tsc type error TS2345).
function closePanel(force = false): void {
  // Never let Esc/backdrop interrupt an in-flight request; the successful
  // trigger path passes force=true after the server confirms the run.
  if (submitting.value && !force) return;
  panelOpen.value = false;
  panelError.value = '';
  confirmChecked.value = false;
  pendingSourceId.value = '';
  pendingKey.value = '';
  const target = lastFocused.value;
  lastFocused.value = null;
  void nextTick(() => target?.focus());
}

function cancelTrigger(): void {
  closePanel();
}

async function confirmTrigger(): Promise<void> {
  if (!panelOpen.value || !confirmChecked.value || submitting.value) return;
  submitting.value = true;
  panelError.value = '';
  try {
    const response = await triggerSourceRun(pendingSourceId.value, pendingKey.value);
    // Keep only the current-session run projection in memory; never persist
    // health data or any other response fields.
    records.value = upsertRunRecord(records.value, response);
    closePanel(true);
  } catch (error: unknown) {
    const err = error as { status?: number; code?: string; message?: string };
    const status = err.status ?? 0;
    panelError.value = triggerErrorMessage(
      status,
      err.code ?? '',
      err.message ?? '触发采集失败，请稍后重试。',
    );
    if (isAuthError(status)) {
      // The shared transport already cleared the stale token; credentials are
      // re-entered at runtime on the login form, never stored in code or logs.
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
});
onUnmounted(() => {
  window.removeEventListener('keydown', onPanelKeydown);
});
</script>

<style scoped>
.admin-shell {
  max-width: 1200px;
  margin: 24px auto;
  padding: 0 16px;
}
.sr-primary,
.sr-secondary,
.sr-form,
.sr-records {
  margin-bottom: 12px;
}
.sr-focus-note {
  margin: 4px 0 0;
  font-size: 13px;
  color: #576b95;
}
.sr-record {
  margin-bottom: 8px;
}
.sr-record__run-id,
.sr-record__source,
.sr-record__status {
  margin: 4px 0;
}
.sr-error,
.sr-empty {
  margin: 8px 0;
}
.sr-panel-backdrop {
  position: fixed;
  inset: 0;
  z-index: 20;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 16px;
  background: rgba(0, 0, 0, 0.4);
}
.sr-panel {
  width: min(560px, 100%);
  max-height: 90vh;
  overflow-y: auto;
  box-shadow: 0 8px 24px rgba(0, 0, 0, 0.2);
}
.sr-panel__context {
  margin: 4px 0 0;
  color: #888;
}
.sr-confirm {
  background: #fff4f4;
}
.sr-confirm__impact {
  margin: 4px 0;
}
</style>
