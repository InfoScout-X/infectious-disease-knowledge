import type { components } from '@liubing/contracts';
import { adminFetch, AdminApiError } from './apiClient';

// Alias derived from the generated contract via `components['schemas']`.
// The package import above is type-only, so this module has no runtime
// dependency on contracts and fabricates no top-level package exports.
type SourceRunResponse = components['schemas']['SourceRunResponse'];
type SourceRunStatus = SourceRunResponse['status'];

const SOURCES_PATH = '/admin/sources';
const SOURCE_ID_MAX = 64;
const IDEMPOTENCY_KEY_RE = /^[A-Za-z0-9_-]{16,64}$/;
const RUN_STATUS_LABELS: Record<SourceRunStatus, string> = {
  RUNNING: '运行中',
  SUCCESS: '成功',
  PARTIAL_FAILED: '部分失败',
  FAILED: '失败',
};

function requireSourceId(value: unknown): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new Error('采集来源 ID 无效。');
  }
  if (value.length > SOURCE_ID_MAX) {
    throw new Error('采集来源 ID 长度不能超过 64。');
  }
  return value;
}

/** Path for POST /admin/sources/{sourceId}/runs with an encoded source id. */
export function sourceRunPath(sourceId: string): string {
  return `${SOURCES_PATH}/${encodeURIComponent(requireSourceId(sourceId))}/runs`;
}

/**
 * Trims and strictly validates an Idempotency-Key against the contract
 * pattern ^[A-Za-z0-9_-]{16,64}$; any illegal input throws before a request.
 */
export function normalizeIdempotencyKey(value: string): string {
  if (typeof value !== 'string') {
    throw new Error('幂等键格式无效，须为 16–64 位字母、数字、下划线或连字符。');
  }
  const key = value.trim();
  if (!IDEMPOTENCY_KEY_RE.test(key)) {
    throw new Error('幂等键格式无效，须为 16–64 位字母、数字、下划线或连字符。');
  }
  return key;
}

/** True only for a missing/disabled source (404 SOURCE_NOT_FOUND). */
export function isSourceNotFound(status: number, code: string): boolean {
  return status === 404 && code === 'SOURCE_NOT_FOUND';
}

/** True only for a source already running (409 SOURCE_LOCKED). */
export function isSourceLocked(status: number, code: string): boolean {
  return status === 409 && code === 'SOURCE_LOCKED';
}

/** True only for a reused idempotency key (409 IDEMPOTENCY_KEY_REUSED). */
export function isKeyReused(status: number, code: string): boolean {
  return status === 409 && code === 'IDEMPOTENCY_KEY_REUSED';
}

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

/** Display label for an ingestion run status; unknown values degrade safely. */
export function runStatusLabel(status: SourceRunStatus): string {
  return RUN_STATUS_LABELS[status] ?? '未知状态';
}

/**
 * Triggers one admin source run. Reuses the shared adminFetch transport so
 * auth/error handling stays in one place; the Idempotency-Key travels in the
 * header, the request has no body, and both 202 and 200 responses are
 * returned verbatim as SourceRunResponse.
 */
export async function triggerSourceRun(
  sourceId: string,
  idempotencyKey: string,
  fetchImpl?: typeof fetch,
): Promise<SourceRunResponse> {
  const path = sourceRunPath(sourceId);
  const key = normalizeIdempotencyKey(idempotencyKey);
  return adminFetch<SourceRunResponse>(path, {
    method: 'POST',
    headers: { 'Idempotency-Key': key },
  }, fetchImpl);
}

// Thin typed wrapper: all auth/error behaviour stays in the shared adminFetch
// and AdminApiError; nothing here re-implements transport concerns.
export { AdminApiError };

export type { SourceRunResponse, SourceRunStatus };
