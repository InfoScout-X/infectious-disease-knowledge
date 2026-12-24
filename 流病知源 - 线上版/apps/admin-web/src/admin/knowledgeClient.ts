import type { components } from '@liubing/contracts';
import { adminFetch, AdminApiError } from './apiClient';

// Aliases derived from the generated contract via `components['schemas']`.
// The package import above is type-only, so this module has no runtime
// dependency on contracts and fabricates no top-level package exports.
type ArticleContent = components['schemas']['ArticleContent'];
type AdminKnowledgeArticleListResponse = components['schemas']['AdminKnowledgeArticleListResponse'];
type AdminKnowledgeVersionDetail = components['schemas']['AdminKnowledgeVersionDetail'];
type AdminUpdateDraftRequest = components['schemas']['AdminUpdateDraftRequest'];
type AdminKnowledgeTransitionRequest = components['schemas']['AdminKnowledgeTransitionRequest'];
type AdminKnowledgeTransitionResponse = components['schemas']['AdminKnowledgeTransitionResponse'];
type AdminCreateArticleRequest = components['schemas']['AdminCreateArticleRequest'];
type AdminCreateArticleResponse = components['schemas']['AdminCreateArticleResponse'];

type ArticleState = AdminKnowledgeVersionDetail['state'];
type TransitionAction = AdminKnowledgeTransitionRequest['action'];

const ARTICLES_PATH = '/admin/knowledge/articles';
const DISEASE_CODE_RE = /^[A-Z0-9_-]{1,64}$/;
// Runtime mirrors of the contract enums; validation must be explicit and
// cannot rely on erased TypeScript types.
const ARTICLE_STATES: readonly ArticleState[] = [
  'DRAFT', 'IN_REVIEW', 'PUBLISHED', 'SUPERSEDED', 'WITHDRAWN',
];
const TRANSITION_ACTIONS: readonly TransitionAction[] = [
  'SUBMIT_REVIEW', 'REQUEST_CHANGES', 'PUBLISH', 'WITHDRAW',
];
const NOTE_REQUIRED_ACTIONS: readonly TransitionAction[] = ['REQUEST_CHANGES', 'WITHDRAW'];
const TITLE_MAX = 120;
const SUMMARY_MAX = 300;
const NOTE_MAX = 300;
const LIST_LIMIT_MAX = 50;

function requireDiseaseCode(value: unknown): string {
  if (typeof value !== 'string' || !DISEASE_CODE_RE.test(value)) {
    throw new Error('疾病编码格式无效。');
  }
  return value;
}

function requireArticleId(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('文章条目 ID 无效。');
  }
  return value;
}

function requireVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1) {
    throw new Error('版本号无效。');
  }
  return value;
}

function requireLockVersion(value: unknown): number {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 0) {
    throw new Error('锁版本无效。');
  }
  return value;
}

function requireText(value: unknown, label: string, min: number, max: number): string {
  if (typeof value !== 'string') throw new Error(`${label}格式无效。`);
  const text = value.trim();
  if (text.length < min || text.length > max) {
    throw new Error(`${label}长度须在 ${min}..${max} 之间。`);
  }
  return text;
}

function normalizedNote(value: unknown): string | null {
  if (value === null || value === undefined) return null;
  if (typeof value !== 'string') throw new Error('说明格式无效。');
  const trimmed = value.trim();
  return trimmed === '' ? null : trimmed;
}

/** GET /admin/knowledge/articles with only the filters actually supplied. */
export function articleListPath(
  diseaseCode?: string,
  state?: ArticleState,
  cursor?: string | null,
  limit?: number,
): string {
  const params = new URLSearchParams();
  // Only undefined/null mean "not supplied". An explicitly supplied empty or
  // malformed value must fail validation rather than silently disappear.
  if (diseaseCode !== undefined && diseaseCode !== null) {
    params.set('diseaseCode', requireDiseaseCode(diseaseCode));
  }
  if (state !== undefined && state !== null) {
    if (typeof state !== 'string' || !ARTICLE_STATES.includes(state as ArticleState)) {
      throw new Error('文章状态无效。');
    }
    params.set('state', state);
  }
  if (cursor !== undefined && cursor !== null && cursor !== '') {
    if (typeof cursor !== 'string') throw new Error('游标格式无效。');
    params.set('cursor', cursor);
  }
  if (limit !== undefined && limit !== null) {
    if (typeof limit !== 'number' || !Number.isInteger(limit) || limit < 1 || limit > LIST_LIMIT_MAX) {
      throw new Error(`分页大小须在 1..${LIST_LIMIT_MAX} 之间。`);
    }
    params.set('limit', String(limit));
  }
  const query = params.toString();
  return `${ARTICLES_PATH}${query ? `?${query}` : ''}`;
}

/** POST /admin/knowledge/articles shares the collection path with the list. */
export function createArticlePath(): string {
  return ARTICLES_PATH;
}

/** POST /admin/knowledge/articles/{articleId}/versions creates a new draft version. */
export function createVersionPath(articleId: string): string {
  return `${ARTICLES_PATH}/${encodeURIComponent(requireArticleId(articleId))}/versions`;
}

/** Path for one article version. */
export function versionPath(articleId: string, version: number): string {
  const id = encodeURIComponent(requireArticleId(articleId));
  return `${ARTICLES_PATH}/${id}/versions/${requireVersion(version)}`;
}

/** Path for one article version state transition. */
export function versionTransitionPath(articleId: string, version: number): string {
  return `${versionPath(articleId, version)}/transitions`;
}

/** Request body for POST /admin/knowledge/articles. */
export function buildCreateArticleBody(diseaseCode: string): AdminCreateArticleRequest {
  return { diseaseCode: requireDiseaseCode(diseaseCode) };
}

export interface UpdateDraftInput {
  title: string;
  summary: string;
  content: ArticleContent;
  changeNote: string;
}

/** Full replacement body for PUT .../versions/{version}; lockVersion comes from the loaded detail. */
export function buildUpdateDraftPayload(
  detail: AdminKnowledgeVersionDetail,
  input: UpdateDraftInput,
): AdminUpdateDraftRequest {
  if (!detail || typeof detail !== 'object') throw new Error('版本详情缺失。');
  const lockVersion = requireLockVersion(detail.lockVersion);
  if (!input || typeof input !== 'object') throw new Error('草稿内容缺失。');
  const title = requireText(input.title, '标题', 1, TITLE_MAX);
  const summary = requireText(input.summary, '摘要', 0, SUMMARY_MAX);
  const changeNote = requireText(input.changeNote, '变更说明', 0, NOTE_MAX);
  const content = input.content;
  if (content === null || typeof content !== 'object' || content.schemaVersion !== 1
      || !Array.isArray(content.sections) || !Array.isArray(content.timeline)) {
    throw new Error('知识内容格式无效。');
  }
  return { title, summary, content, changeNote, lockVersion };
}

export interface TransitionInput {
  action: TransitionAction;
  lockVersion: number;
  note?: string | null;
}

/** Body for POST .../versions/{version}/transitions; note is mandatory for reject/withdraw. */
export function buildTransitionPayload(input: TransitionInput): AdminKnowledgeTransitionRequest {
  if (!input || typeof input !== 'object') throw new Error('迁移输入缺失。');
  if (typeof input.action !== 'string' || !TRANSITION_ACTIONS.includes(input.action)) {
    throw new Error('未知迁移动作。');
  }
  const lockVersion = requireLockVersion(input.lockVersion);
  const note = normalizedNote(input.note);
  if (note !== null && note.length > NOTE_MAX) throw new Error('说明不能超过 300 字。');
  if (NOTE_REQUIRED_ACTIONS.includes(input.action) && note === null) {
    throw new Error('驳回或撤回必须填写说明。');
  }
  return { action: input.action, lockVersion, note };
}

export interface ArticleListQuery {
  diseaseCode?: string;
  state?: ArticleState;
  cursor?: string | null;
  limit?: number;
}

// Thin typed wrappers: all auth/error behaviour stays in the shared adminFetch
// and AdminApiError; nothing here re-implements transport concerns.
export { AdminApiError };

export async function listKnowledgeArticles(
  query: ArticleListQuery = {},
  fetchImpl?: typeof fetch,
): Promise<AdminKnowledgeArticleListResponse> {
  return adminFetch<AdminKnowledgeArticleListResponse>(
    articleListPath(query.diseaseCode, query.state, query.cursor, query.limit),
    {},
    fetchImpl,
  );
}

export async function createArticle(
  diseaseCode: string,
  fetchImpl?: typeof fetch,
): Promise<AdminCreateArticleResponse> {
  return adminFetch<AdminCreateArticleResponse>(createArticlePath(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(buildCreateArticleBody(diseaseCode)),
  }, fetchImpl);
}

export async function createKnowledgeVersion(
  articleId: string,
  fetchImpl?: typeof fetch,
): Promise<AdminKnowledgeVersionDetail> {
  return adminFetch<AdminKnowledgeVersionDetail>(createVersionPath(articleId), {
    method: 'POST',
  }, fetchImpl);
}

export async function getArticleVersion(
  articleId: string,
  version: number,
  fetchImpl?: typeof fetch,
): Promise<AdminKnowledgeVersionDetail> {
  return adminFetch<AdminKnowledgeVersionDetail>(versionPath(articleId, version), {}, fetchImpl);
}

export async function saveArticleDraft(
  articleId: string,
  version: number,
  payload: AdminUpdateDraftRequest,
  fetchImpl?: typeof fetch,
): Promise<AdminKnowledgeVersionDetail> {
  return adminFetch<AdminKnowledgeVersionDetail>(versionPath(articleId, version), {
    method: 'PUT',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, fetchImpl);
}

export async function transitionArticleVersion(
  articleId: string,
  version: number,
  payload: AdminKnowledgeTransitionRequest,
  fetchImpl?: typeof fetch,
): Promise<AdminKnowledgeTransitionResponse> {
  return adminFetch<AdminKnowledgeTransitionResponse>(versionTransitionPath(articleId, version), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  }, fetchImpl);
}

export type {
  ArticleContent,
  AdminKnowledgeArticleListResponse,
  AdminKnowledgeVersionDetail,
  AdminUpdateDraftRequest,
  AdminKnowledgeTransitionRequest,
  AdminKnowledgeTransitionResponse,
  AdminCreateArticleRequest,
  AdminCreateArticleResponse,
};
