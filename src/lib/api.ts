class ApiError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export async function api<T = any>(path: string, options: RequestInit = {}): Promise<T> {
  const res = await fetch(path, {
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    const ct = res.headers.get('content-type') || '';
    try {
      if (ct.includes('application/json')) {
        const data = await res.json();
        if (data?.error) msg = data.error;
      } else if (res.status === 401) {
        msg = 'Authentication blocked by server/proxy (non-JSON 401). Ensure the Express backend is running and /api/* is not gated.';
      } else if (res.status === 404 && path.startsWith('/api/')) {
        msg = 'API endpoint not found (404). Make sure the Node.js Express server is running.';
      }
    } catch {
      // ignore non-json error body
    }
    throw new ApiError(msg, res.status);
  }

  return res.json();
}

export { ApiError };
