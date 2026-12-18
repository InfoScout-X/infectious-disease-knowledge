import type { components } from '@liubing/contracts';

// The contracts package exposes schemas through `components['schemas']`, not as
// top-level named exports. Derive the admin aliases from that real export so
// every type here stays tied to the generated OpenAPI contract (no fabricated
// module exports and no runtime dependency).
type AdminLoginRequest = components['schemas']['AdminLoginRequest'];
type AdminLoginResponse = components['schemas']['AdminLoginResponse'];
type AdminDynamicQueueResponse = components['schemas']['AdminDynamicQueueResponse'];
type AdminDynamicTransitionRequest = components['schemas']['AdminDynamicTransitionRequest'];
type AdminDynamicTransitionResponse = components['schemas']['AdminDynamicTransitionResponse'];
type ApiErrorEnvelope = components['schemas']['Error'];

/**
 * Typed failure for every non-2xx admin API response.
 *
 * The contract field names (code/message/details/requestId/retryable) are
 * exposed verbatim so callers can render the server-provided Chinese message
 * without re-interpreting an HTTP status.
 */
export class AdminApiError extends Error {
  readonly code: string;
  readonly details: ApiErrorEnvelope['details'];
  readonly requestId: string;
  readonly retryable: boolean;
  readonly status: number;

  constructor(status: number, envelope: ApiErrorEnvelope) {
    super(envelope.message);
    this.name = 'AdminApiError';
    this.status = status;
    this.code = envelope.code;
    this.details = envelope.details;
    this.requestId = envelope.requestId;
    this.retryable = envelope.retryable;
  }
}

const TOKEN_KEY = 'adminAccessToken';
const EXPIRY_KEY = 'adminAccessTokenExpiresAt';
// 30-minute lifetime. Login responses also carry expiresIn; both paths are
// clamped to this ceiling so a stored token can never outlive the policy.
const TOKEN_TTL_MS = 30 * 60 * 1000;
const CLEAR_STATUSES = new Set([401, 423]);
const LOGIN_PATH = '/admin/auth/sessions';

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function session(): Store | null {
  try {
    const store = globalThis.sessionStorage;
    return store && typeof store.getItem === 'function' ? store : null;
  } catch {
    return null;
  }
}

/** Returns the stored token only while it is present and unexpired. */
export function readAdminAccessToken(now: number = Date.now()): string | null {
  const store = session();
  if (!store) return null;
  let token: string | null;
  let expiresAt: string | null;
  try {
    token = store.getItem(TOKEN_KEY);
    expiresAt = store.getItem(EXPIRY_KEY);
  } catch {
    return null;
  }
  if (!token) return null;
  if (!isTokenValid(token, expiresAt, now)) {
    clearAdminAccessToken();
    return null;
  }
  return token;
}

/** Removes the token and its expiry timestamp (idempotent). */
export function clearAdminAccessToken(): void {
  const store = session();
  if (!store) return;
  try {
    store.removeItem(TOKEN_KEY);
    store.removeItem(EXPIRY_KEY);
  } catch {
    // Storage may be unavailable (private mode); clearing is best-effort.
  }
}

/**
 * Pure validity check: true only for a non-blank token with a finite expiry
 * strictly in the future. No storage access, so the same inputs always yield
 * the same result. A missing or malformed expiry is treated as invalid.
 */
export function isTokenValid(
  token: string | null | undefined,
  expiresAt: number | string | null | undefined,
  now: number = Date.now(),
): boolean {
  if (typeof token !== 'string' || token.trim() === '') return false;
  if (expiresAt === null || expiresAt === undefined || expiresAt === '') return false;
  const expiry = typeof expiresAt === 'number' ? expiresAt : Number(expiresAt);
  return Number.isFinite(expiry) && expiry > now;
}

function saveAdminAccessToken(token: string, expiresIn: number | undefined, now: number): void {
  const store = session();
  if (!store) return;
  const seconds = typeof expiresIn === 'number' && Number.isFinite(expiresIn) && expiresIn > 0
    ? Math.min(expiresIn, TOKEN_TTL_MS / 1000)
    : TOKEN_TTL_MS / 1000;
  const expiresAt = now + seconds * 1000;
  try {
    store.setItem(TOKEN_KEY, token);
    store.setItem(EXPIRY_KEY, String(expiresAt));
  } catch {
    // Never log the credential; storage failure is handled by the caller
    // re-reading through readAdminAccessToken().
  }
}

/**
 * Pure Authorization-header builder for an explicitly supplied token; empty
 * when there is none. Callers obtain the token via readAdminAccessToken(), so
 * this helper never reads storage and stays deterministic for a given input.
 */
export function authHeader(token: string | null | undefined): Record<string, string> {
  return typeof token === 'string' && token.trim() !== '' ? { Authorization: `Bearer ${token}` } : {};
}

/** Converts an unknown thrown value into the contract error envelope shape. */
export function normalizeError(value: unknown): ApiErrorEnvelope {
  if (value instanceof AdminApiError) {
    return {
      code: value.code,
      message: value.message,
      details: value.details,
      requestId: value.requestId,
      retryable: value.retryable,
    };
  }
  if (value instanceof Error) {
    return {
      code: 'INTERNAL_ERROR',
      message: value.message,
      details: [],
      requestId: '',
      retryable: false,
    };
  }
  if (value !== null && typeof value === 'object') {
    const raw = value as Partial<ApiErrorEnvelope>;
    return {
      code: typeof raw.code === 'string' ? raw.code : 'INTERNAL_ERROR',
      message: typeof raw.message === 'string' ? raw.message : '服务开小差了，请稍后再试',
      details: Array.isArray(raw.details) ? raw.details : [],
      requestId: typeof raw.requestId === 'string' ? raw.requestId : '',
      retryable: typeof raw.retryable === 'boolean' ? raw.retryable : false,
    };
  }
  return {
    code: 'INTERNAL_ERROR',
    message: typeof value === 'string' && value ? value : '服务开小差了，请稍后再试',
    details: [],
    requestId: '',
    retryable: false,
  };
}

/**
 * Performs an authenticated admin request. 401/423 invalidate the stored
 * token; every non-2xx response rejects with a typed AdminApiError.
 */
export async function adminFetch<T>(
  input: string,
  init: RequestInit = {},
  fetchImpl: typeof fetch = globalThis.fetch,
): Promise<T> {
  const headers = new Headers(init.headers);
  for (const [name, value] of Object.entries(authHeader(readAdminAccessToken()))) headers.set(name, value);

  const response = await fetchImpl(input, { ...init, headers });
  if (!response.ok) {
    if (CLEAR_STATUSES.has(response.status)) clearAdminAccessToken();
    let envelope: ApiErrorEnvelope;
    try {
      envelope = normalizeError(await response.json());
    } catch {
      envelope = normalizeError(null);
    }
    throw new AdminApiError(response.status, envelope);
  }
  return response.json() as Promise<T>;
}

/**
 * Exchanges form-supplied credentials for an admin token. Credentials are
 * never logged: they exist only in the request body and are not retained.
 */
export async function adminLogin(
  credentials: AdminLoginRequest,
  fetchImpl: typeof fetch = globalThis.fetch,
  now: number = Date.now(),
): Promise<AdminLoginResponse> {
  const response = await fetchImpl(LOGIN_PATH, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(credentials),
  });
  if (!response.ok) {
    let envelope: ApiErrorEnvelope;
    try {
      envelope = normalizeError(await response.json());
    } catch {
      envelope = normalizeError(null);
    }
    throw new AdminApiError(response.status, envelope);
  }
  const payload = (await response.json()) as AdminLoginResponse;
  if (payload?.adminAccessToken) saveAdminAccessToken(payload.adminAccessToken, payload.expiresIn, now);
  return payload;
}

/** Query path for the admin review queue (typed for step 2 reuse). */
export function queuePath(
  status?: 'PENDING_REVIEW' | 'FAILED',
  cursor?: string | null,
  limit?: number,
): string {
  const params = new URLSearchParams();
  if (status) params.set('status', status);
  if (cursor) params.set('cursor', cursor);
  if (typeof limit === 'number' && Number.isFinite(limit) && limit > 0) {
    params.set('limit', String(Math.floor(limit)));
  }
  const query = params.toString();
  return `/admin/dynamics/review-queue${query ? `?${query}` : ''}`;
}

/** Path for a single admin dynamic state transition. */
export function transitionPath(id: string): string {
  return `/admin/dynamics/${encodeURIComponent(id)}/transitions`;
}

// Re-export the locally derived aliases so downstream steps can reuse the
// contract types without reaching into `components` themselves. The import
// above is type-only, so this produces no runtime dependency.
export type {
  AdminLoginRequest,
  AdminLoginResponse,
  AdminDynamicQueueResponse,
  AdminDynamicTransitionRequest,
  AdminDynamicTransitionResponse,
  ApiErrorEnvelope as Error,
};
