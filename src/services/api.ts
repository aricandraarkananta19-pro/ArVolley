// Server-verified Bearer session token held strictly in memory (never localStorage/sessionStorage)
let authToken: string | null = null;
let activeOrgId: string | null = null;

export function setAuthContext(token: string | null, orgId: string | null) {
  authToken = token;
  activeOrgId = orgId;
}

export function getAuthToken(): string | null {
  return authToken;
}

export class ApiError extends Error {
  status: number;
  details?: unknown;
  constructor(message: string, status: number, details?: unknown) {
    super(message);
    this.status = status;
    this.details = details;
  }
}

export async function apiRequest<T>(
  path: string,
  options: {
    method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
    body?: unknown;
    skipAuth?: boolean;
  } = {}
): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (!options.skipAuth && authToken) {
    headers.Authorization = `Bearer ${authToken}`;
  }
  if (!options.skipAuth && activeOrgId) {
    headers['X-Organization-Id'] = activeOrgId;
  }

  const res = await fetch(`/api/v1${path}`, {
    method: options.method ?? 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    throw new ApiError(
      data?.error || `Permintaan gagal (${res.status})`,
      res.status,
      data?.errors || data?.details
    );
  }
  return data as T;
}
