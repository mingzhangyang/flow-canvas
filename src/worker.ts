export interface Env {
  DB: any;
  ASSETS: any;
}

interface DiagramRow {
  id: string;
  title: string;
  description: string;
  tags_json: string;
  code: string;
  config_json: string;
  created_at: number;
  updated_at: number;
}

const ID_ALPHABET = 'abcdefghjkmnpqrstuvwxyz23456789';
const MAX_TITLE_LENGTH = 120;
const MAX_DESCRIPTION_LENGTH = 500;
const MAX_CODE_LENGTH = 120_000;
const MAX_TAG_COUNT = 10;
const MAX_TAG_LENGTH = 24;

function jsonResponse(payload: unknown, status = 200) {
  return new Response(JSON.stringify(payload), {
    status,
    headers: {
      'content-type': 'application/json; charset=utf-8',
      'cache-control': 'no-store',
    },
  });
}

function badRequest(message: string) {
  return jsonResponse({ error: message }, 400);
}

function notFound(message = 'Not found') {
  return jsonResponse({ error: message }, 404);
}

function generateId(length = 10) {
  const bytes = new Uint8Array(length);
  crypto.getRandomValues(bytes);
  let id = '';
  for (let i = 0; i < bytes.length; i += 1) {
    id += ID_ALPHABET[bytes[i] % ID_ALPHABET.length];
  }
  return id;
}

function normalizeText(value: unknown, fallback = '') {
  if (typeof value !== 'string') return fallback;
  return value.trim();
}

function normalizeTags(value: unknown) {
  if (!Array.isArray(value)) return [] as string[];

  const tags = value
    .map((tag) => (typeof tag === 'string' ? tag.trim().toLowerCase() : ''))
    .filter(Boolean)
    .slice(0, MAX_TAG_COUNT)
    .map((tag) => tag.slice(0, MAX_TAG_LENGTH));

  return Array.from(new Set(tags));
}

function parseTags(raw: string | null) {
  if (!raw) return [] as string[];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((item) => typeof item === 'string') : [];
  } catch {
    return [];
  }
}

function parseConfig(raw: string) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function toSummary(row: DiagramRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    tags: parseTags(row.tags_json),
    previewCode: row.code.slice(0, 280),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function toDetail(row: DiagramRow) {
  return {
    id: row.id,
    title: row.title,
    description: row.description,
    tags: parseTags(row.tags_json),
    code: row.code,
    config: parseConfig(row.config_json),
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

function matchDiagramPath(pathname: string) {
  const match = pathname.match(/^\/api\/diagrams\/([a-z0-9_-]{6,64})$/i);
  return match?.[1] ?? null;
}

async function handleCreateDiagram(request: Request, env: Env) {
  let body: any;
  try {
    body = await request.json();
  } catch {
    return badRequest('Invalid JSON body');
  }

  const title = normalizeText(body?.title, 'Untitled Diagram').slice(0, MAX_TITLE_LENGTH) || 'Untitled Diagram';
  const description = normalizeText(body?.description).slice(0, MAX_DESCRIPTION_LENGTH);
  const code = typeof body?.code === 'string' ? body.code : '';
  const config = body?.config ?? null;
  const tags = normalizeTags(body?.tags);

  if (!code.trim()) {
    return badRequest('Code is required');
  }

  if (code.length > MAX_CODE_LENGTH) {
    return badRequest(`Code is too large (max ${MAX_CODE_LENGTH} characters)`);
  }

  if (!config || typeof config !== 'object') {
    return badRequest('Config is required');
  }

  const now = Date.now();
  let id = generateId();

  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      await env.DB.prepare(
        `INSERT INTO diagrams (id, title, description, tags_json, code, config_json, visibility, created_at, updated_at)
         VALUES (?, ?, ?, ?, ?, ?, 'public', ?, ?)`
      )
        .bind(id, title, description, JSON.stringify(tags), code, JSON.stringify(config), now, now)
        .run();
      break;
    } catch (error: any) {
      if (attempt === 3 || !String(error?.message ?? '').toLowerCase().includes('unique')) {
        return jsonResponse({ error: 'Failed to save diagram' }, 500);
      }
      id = generateId();
    }
  }

  const origin = new URL(request.url).origin;
  return jsonResponse({
    id,
    shareUrl: `${origin}/d/${id}`,
  }, 201);
}

async function handleGetDiagram(id: string, env: Env) {
  const row = await env.DB.prepare(
    `SELECT id, title, description, tags_json, code, config_json, created_at, updated_at
     FROM diagrams
     WHERE id = ? AND visibility = 'public'`
  )
    .bind(id)
    .first() as DiagramRow | null;

  if (!row) {
    return notFound('Diagram not found');
  }

  return jsonResponse({ item: toDetail(row) });
}

async function handleListGallery(request: Request, env: Env) {
  const url = new URL(request.url);
  const q = normalizeText(url.searchParams.get('q'));
  const tag = normalizeText(url.searchParams.get('tag')).toLowerCase();
  const limit = Math.min(Number.parseInt(url.searchParams.get('limit') ?? '24', 10) || 24, 60);
  const page = Math.max(Number.parseInt(url.searchParams.get('page') ?? '1', 10) || 1, 1);
  const offset = (page - 1) * limit;

  let sql = `
    SELECT id, title, description, tags_json, code, config_json, created_at, updated_at
    FROM diagrams
    WHERE visibility = 'public'
  `;
  const params: unknown[] = [];

  if (q) {
    sql += ' AND (title LIKE ? OR description LIKE ?)';
    const keyword = `%${q}%`;
    params.push(keyword, keyword);
  }

  if (tag) {
    sql += ' AND tags_json LIKE ?';
    params.push(`%"${tag}"%`);
  }

  sql += ' ORDER BY updated_at DESC LIMIT ? OFFSET ?';
  params.push(limit, offset);

  const queryResult = await env.DB.prepare(sql).bind(...params).all() as { results?: DiagramRow[] };
  const items = (queryResult.results ?? []).map(toSummary);

  return jsonResponse({
    items,
    page,
    limit,
    hasMore: items.length === limit,
  });
}

async function handleApiRequest(request: Request, env: Env) {
  const url = new URL(request.url);

  if (request.method === 'GET' && url.pathname === '/api/health') {
    return jsonResponse({ ok: true });
  }

  if (request.method === 'GET' && url.pathname === '/api/gallery') {
    return handleListGallery(request, env);
  }

  if (request.method === 'POST' && url.pathname === '/api/diagrams') {
    return handleCreateDiagram(request, env);
  }

  const diagramId = matchDiagramPath(url.pathname);
  if (request.method === 'GET' && diagramId) {
    return handleGetDiagram(diagramId, env);
  }

  return notFound();
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const url = new URL(request.url);

    if (url.pathname.startsWith('/api/')) {
      return handleApiRequest(request, env);
    }

    return env.ASSETS.fetch(request);
  },
};
