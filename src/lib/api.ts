// Session & CSRF tokens are stored strictly in JS memory (never localStorage or sessionStorage)
let userToken: string | null = null;
let userCsrfToken: string | null = null;
let adminToken: string | null = null;
let adminCsrfToken: string | null = null;

export function setUserAuth(token: string | null, csrf: string | null): void {
  userToken = token;
  userCsrfToken = csrf;
}

export function setAdminAuth(token: string | null, csrf: string | null): void {
  adminToken = token;
  adminCsrfToken = csrf;
}

export function getAdminToken(): string | null {
  return adminToken;
}

export class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

async function request<T>(
  path: string,
  options: RequestInit = {},
  scope: 'user' | 'admin' | 'public' = 'user'
): Promise<T> {
  const headers: Record<string, string> = {
    'X-Requested-With': 'XMLHttpRequest',
    ...(options.headers as Record<string, string> | undefined),
  };

  if (options.body && !(options.body instanceof FormData)) {
    headers['Content-Type'] = 'application/json';
  }

  if (scope === 'admin') {
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
    if (adminCsrfToken) headers['X-CSRF-Token'] = adminCsrfToken;
  } else if (scope === 'user') {
    if (userToken) headers['Authorization'] = `Bearer ${userToken}`;
    if (userCsrfToken) headers['X-CSRF-Token'] = userCsrfToken;
  }

  const res = await fetch(path, {
    ...options,
    headers,
    credentials: 'include',
  });

  const contentType = res.headers.get('content-type') || '';
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    if (contentType.includes('application/json')) {
      const body = (await res.json().catch(() => null)) as { error?: string } | null;
      if (body?.error) message = body.error;
    }
    throw new ApiError(message, res.status);
  }

  if (contentType.includes('application/json')) {
    return (await res.json()) as T;
  }
  return (await res.text()) as unknown as T;
}

export const api = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }, 'user'),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }, 'user'),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }, 'user'),
  publicGet: <T>(path: string) => request<T>(path, { method: 'GET' }, 'public'),
};

export const adminApi = {
  get: <T>(path: string) => request<T>(path, { method: 'GET' }, 'admin'),
  post: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'POST', body: body ? JSON.stringify(body) : undefined }, 'admin'),
  patch: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PATCH', body: body ? JSON.stringify(body) : undefined }, 'admin'),
  put: <T>(path: string, body?: unknown) =>
    request<T>(path, { method: 'PUT', body: body ? JSON.stringify(body) : undefined }, 'admin'),
  del: <T>(path: string) => request<T>(path, { method: 'DELETE' }, 'admin'),
  download: async (path: string, filename: string) => {
    const headers: Record<string, string> = { 'X-Requested-With': 'XMLHttpRequest' };
    if (adminToken) headers['Authorization'] = `Bearer ${adminToken}`;
    const res = await fetch(path, { headers, credentials: 'include' });
    if (!res.ok) throw new ApiError('Failed to download file.', res.status);
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  },
};

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    const ta = document.createElement('textarea');
    ta.value = text;
    ta.style.position = 'fixed';
    ta.style.left = '-9999px';
    document.body.appendChild(ta);
    ta.select();
    try {
      const ok = document.execCommand('copy');
      ta.remove();
      return ok;
    } catch {
      ta.remove();
      return false;
    }
  }
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return 'No expiry';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const normalized = iso.includes('T') ? iso : iso.replace(' ', 'T') + 'Z';
  const d = new Date(normalized);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString('en-US', {
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}
