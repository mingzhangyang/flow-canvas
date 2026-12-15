export class ApiError extends Error {
  constructor(readonly status: number, message: string, readonly headers: Record<string, string> = {}) {
    super(message);
  }
}

export function json(data: unknown, status = 200, headers = {}) {
  return Response.json(data, { status, headers: {
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    'Cross-Origin-Resource-Policy': 'same-origin',
    ...headers,
  } });
}

export function failure(error: unknown, operation: string) {
  const fault = error instanceof ApiError ? error : new ApiError(500, 'Internal server error');
  if (fault.status >= 500) console.error(JSON.stringify({ event: 'api_failure', operation, status: fault.status }));
  return json({ error: fault.message, status: fault.status }, fault.status, fault.headers);
}

export async function dependency<T>(action: () => Promise<T>): Promise<T> {
  try {
    return await action();
  } catch {
    throw new ApiError(503, 'Service unavailable');
  }
}

export interface Limiter {
  limit(input: { key: string }): Promise<{ success: boolean }>;
}

export async function enforceLimit(request: Request, limiter: Limiter) {
  const key = request.headers.get('CF-Connecting-IP') || 'unknown';
  const result = await dependency(() => limiter.limit({ key }));
  if (typeof result?.success !== 'boolean') throw new ApiError(503, 'Service unavailable');
  if (!result.success) throw new ApiError(429, 'Too many requests', { 'Retry-After': '60' });
}
