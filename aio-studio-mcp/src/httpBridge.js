const ALLOWED = [
  ['GET', /^\/api\/health$/],
  ['GET', /^\/api\/ai-router\/status$/],
  ['POST', /^\/api\/compose$/],
  ['POST', /^\/api\/lyrics$/],
  ['POST', /^\/api\/studio-sync\/text$/],
  ['GET', /^\/api\/byok\/status$/],
  ['POST', /^\/api\/byok\/(connect|refresh|disconnect)$/],
];

export function studioBaseUrl() {
  const raw = (process.env.AIO_STUDIO_URL || 'http://127.0.0.1:3000').replace(/\/$/, '');
  const parsed = new URL(raw);
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    throw new Error('AIO_STUDIO_URL must use http or https');
  }
  return raw;
}

export function assertAllowed(method, apiPath) {
  if (typeof method !== 'string' || typeof apiPath !== 'string') {
    throw new Error('Method and path must be strings');
  }
  const m = method.toUpperCase();
  if (!apiPath.startsWith('/api/') || apiPath.includes('..') || /[\s\r\n\0]/.test(apiPath)) {
    throw new Error('Path must be an /api route with no traversal');
  }
  const pathOnly = apiPath.split('?')[0];
  const ok = ALLOWED.some(([methodName, re]) => methodName === m && re.test(pathOnly));
  if (!ok) throw new Error(`Route not allowlisted: ${m} ${apiPath}`);
}

export async function callStudio(input) {
  assertAllowed(input.method, input.path);
  const headers = { accept: 'application/json' };
  if (input.body !== undefined) headers['content-type'] = 'application/json';
  if (input.bearer) headers.authorization = `Bearer ${input.bearer}`;
  const res = await fetch(`${studioBaseUrl()}${input.path}`, {
    method: input.method.toUpperCase(),
    headers,
    body: input.body !== undefined ? JSON.stringify(input.body) : undefined,
    signal: AbortSignal.timeout(15000),
  });
  const text = await res.text();
  let body = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text.slice(0, 4000);
  }
  return { status: res.status, body };
}
