import { isPublicConfig } from '../config/mermaid-config';
import { prepareMermaidSource, DiagramSecurityError, THUMBNAIL_CODE_MAX } from '../utils/mermaid-source';
import { ApiError } from './http';

export const MAX_BYTES = 192 * 1024;
/** FC4.2: list summaries carry the full code up to this length, for thumbnails. */
export { THUMBNAIL_CODE_MAX };
export const GALLERY_SORTS = ['updated', 'created', 'name'] as const;
export type GallerySortKey = typeof GALLERY_SORTS[number];

function invalid(message: string): never {
  throw new ApiError(400, message);
}

export function checkPublishHeaders(request: Request, origin: string) {
  const site = request.headers.get('Sec-Fetch-Site');
  if (request.headers.get('Origin') !== origin || (site !== null && site !== 'same-origin')) {
    throw new ApiError(403, 'Same-origin publishing required');
  }
  if (!/^application\/json(?:\s*;\s*charset\s*=\s*(?:"utf-8"|utf-8))?$/i.test(request.headers.get('Content-Type') ?? '')
      || request.headers.has('Content-Encoding')) {
    throw new ApiError(415, 'Expected uncompressed UTF-8 application/json');
  }
  const size = request.headers.get('Content-Length');
  if (size !== null && !/^\d+$/.test(size)) invalid('Invalid content length');
  if (Number(size) > MAX_BYTES) throw new ApiError(413, 'Request too large');
}

export async function readBody(request: Request): Promise<unknown> {
  const reader = request.body?.getReader();
  if (!reader) return invalid('JSON body required');
  const bytes = new Uint8Array(MAX_BYTES);
  let used = 0;
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      if (used + value.byteLength > MAX_BYTES) {
        void reader.cancel().catch(() => {});
        throw new ApiError(413, 'Request too large');
      }
      bytes.set(value, used);
      used += value.byteLength;
    }
    return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, used)));
  } catch (error) {
    if (error instanceof ApiError) throw error;
    return invalid('Invalid UTF-8 JSON');
  } finally {
    reader.releaseLock();
  }
}

function text(value: unknown, field: string, max: number) {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x08\x0b\x0c\x0e-\x1f\x7f\uD800-\uDFFF]/u.test(value)) {
    return invalid('Invalid ' + field + ' (max ' + max + ')');
  }
  return value.trim();
}

function tag(value: unknown) {
  const normalized = text(value, 'tag', 24).toLowerCase();
  if (!normalized || normalized.length > 24) invalid('Invalid tag');
  return normalized;
}

export function metadata(title: unknown, description: unknown, tags: unknown) {
  if (!Array.isArray(tags) || tags.length > 10) return invalid('Expected at most 10 tags');
  return {
    title: text(title, 'title', 120) || 'Untitled Diagram',
    description: text(description, 'description', 500),
    tags: [...new Set(tags.map(tag))],
  };
}

export function diagram(body: unknown) {
  if (!body || typeof body !== 'object' || Array.isArray(body)
      || Object.keys(body).some(k => !['title', 'description', 'tags', 'code', 'config'].includes(k))) {
    return invalid('Invalid diagram object');
  }
  const { title = '', description = '', tags = [], code, config } = body as Record<string, unknown>;
  if (!isPublicConfig(config)) return invalid('Invalid strict diagram configuration');
  if (typeof code !== 'string' || !code.trim() || /[\uD800-\uDFFF]/u.test(code)) return invalid('Invalid diagram code');
  try {
    prepareMermaidSource(code);
  } catch (error) {
    if (error instanceof DiagramSecurityError) return invalid(error.message);
    throw error;
  }
  return { ...metadata(title, description, tags), code, config };
}

export function galleryQuery(url: URL) {
  const params = url.searchParams;
  const seen = new Set<string>();
  for (const key of params.keys()) {
    if (seen.has(key) || !['limit', 'page', 'q', 'sort', 'tag'].includes(key)) invalid('Invalid query parameters');
    seen.add(key);
  }
  function integer(key: string, fallback: number, max: number) {
    const raw = params.get(key);
    if (raw === null) return fallback;
    if (!/^[1-9]\d{0,3}$/.test(raw) || Number(raw) > max) invalid('Invalid ' + key);
    return Number(raw);
  }
  const page = integer('page', 1, 1000);
  const limit = integer('limit', 24, 60);
  const offset = (page - 1) * limit;
  if (offset > 10000) invalid('Page too deep');
  const sort = params.get('sort') ?? 'updated';
  if (!(GALLERY_SORTS as readonly string[]).includes(sort)) invalid('Invalid sort');
  return { page, limit, offset, q: text(params.get('q') ?? '', 'query', 100),
    tag: params.has('tag') ? tag(params.get('tag')) : '', sort: sort as GallerySortKey };
}
