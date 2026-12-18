import { ApiError, dependency } from './http';
import { isPublicConfig } from '../config/mermaid-config';
import { diagram, metadata, THUMBNAIL_CODE_MAX, type galleryQuery } from './validation';

interface Row {
  id: string;
  title: string;
  description: string;
  tags_json: string;
  code: string;
  config_json: string;
  created_at: number;
  updated_at: number;
}

type SummaryRow = Omit<Row, 'config_json'> & { config_json: string | null; full_code: string | null };

export interface Database {
  prepare(sql: string): {
    bind(...values: (string | number)[]): {
      run(): Promise<{ success: boolean; meta: { changes: number } }>;
      first(): Promise<Row | null>;
      all(): Promise<{ success: boolean; results: SummaryRow[] }>;
    };
  };
}

export async function insert(db: Database, input: ReturnType<typeof diagram>) {
  const now = Date.now();
  for (let attempt = 0; attempt < 4; attempt++) {
    const id = crypto.randomUUID().replaceAll('-', '').slice(0, 20);
    const result = await dependency(() => db.prepare(
      `INSERT INTO diagrams (id,title,description,tags_json,code,config_json,visibility,created_at,updated_at)
       VALUES (?,?,?,?,?,?,'public',?,?) ON CONFLICT(id) DO NOTHING`
    ).bind(id, input.title, input.description, JSON.stringify(input.tags), input.code,
      JSON.stringify(input.config), now, now).run());
    if (!result?.success || ![0, 1].includes(result.meta?.changes)) throw new ApiError(503, 'Save unavailable');
    if (result.meta.changes === 1) return id;
  }
  throw new ApiError(503, 'Save unavailable');
}

function identity(row: Pick<Row, 'id' | 'created_at' | 'updated_at'>) {
  const { id, created_at: createdAt, updated_at: updatedAt } = row;
  if (typeof id !== 'string' || !/^[a-z0-9_-]{6,64}$/i.test(id) ||
      ![createdAt, updatedAt].every(n => Number.isSafeInteger(n) && n >= 0 && n <= 8.64e15)) {
    throw new ApiError(500, 'Invalid stored record');
  }
  return { id, createdAt, updatedAt };
}

export async function detail(db: Database, id: string) {
  const row = await dependency(() => db.prepare(
    `SELECT id,title,description,tags_json,code,config_json,created_at,updated_at FROM diagrams
     WHERE id = ? AND visibility = 'public'`
  ).bind(id).first());
  if (row === null) throw new ApiError(404, 'Diagram not found');
  try {
    if (typeof row.title !== 'string' || typeof row.description !== 'string') throw new TypeError();
    return { ...identity(row), ...diagram({ title: row.title, description: row.description,
      tags: JSON.parse(row.tags_json), code: row.code, config: JSON.parse(row.config_json) }) };
  } catch {
    console.error(JSON.stringify({ event: 'invalid_diagram' }));
    throw new ApiError(404, 'Diagram not found');
  }
}

// FC4.2: thumbnails need the code and render settings. The code is sent only
// when short enough (THUMBNAIL_CODE_MAX), the settings only when canonical.
function thumbnail(row: SummaryRow) {
  let config: unknown = null;
  try { config = row.config_json === null ? null : JSON.parse(row.config_json); } catch { /* omitted */ }
  return {
    ...(isPublicConfig(config) ? { config } : {}),
    ...(typeof row.full_code === 'string' && row.full_code.length <= THUMBNAIL_CODE_MAX ? { code: row.full_code } : {}),
  };
}

const ORDER = {
  updated: 'updated_at DESC, id DESC',
  created: 'created_at DESC, id DESC',
  name: 'lower(title) ASC, id ASC',
} as const;

function summary(row: SummaryRow) {
  try {
    return { ...identity(row), ...metadata(row.title, row.description, JSON.parse(row.tags_json)),
      previewCode: row.code, ...thumbnail(row) };
  } catch {
    console.error(JSON.stringify({ event: 'invalid_summary' }));
    return null;
  }
}

export async function list(db: Database, query: ReturnType<typeof galleryQuery>) {
  const { page, limit, offset, q, tag, sort } = query;
  let sql = `SELECT id,substr(title,1,121) AS title,substr(description,1,501) AS description,
    substr(tags_json,1,2048) AS tags_json,substr(code,1,280) AS code,
    CASE WHEN length(code) <= ${THUMBNAIL_CODE_MAX} THEN code END AS full_code,
    substr(config_json,1,1024) AS config_json,created_at,updated_at
    FROM diagrams WHERE visibility = 'public'
    AND json_valid(tags_json) AND length(tags_json) <= 2048`;
  const args: (string | number)[] = [];
  if (q) {
    sql += ' AND (instr(lower(title),lower(?)) > 0 OR instr(lower(description),lower(?)) > 0)';
    args.push(q, q);
  }
  if (tag) {
    sql += ` AND EXISTS (SELECT 1 FROM json_each(CASE WHEN json_valid(tags_json) THEN tags_json ELSE '[]' END)
              WHERE type = 'text' AND value = ?)`;
    args.push(tag);
  }
  sql += ` ORDER BY ${ORDER[sort]} LIMIT ? OFFSET ?`;
  const result = await dependency(() => db.prepare(sql).bind(...args, limit + 1, offset).all());
  if (!result?.success || !Array.isArray(result.results)) throw new ApiError(503, 'Gallery unavailable');
  const items = result.results.slice(0, limit).map(summary).filter(item => item !== null);
  return { items, page, limit, hasMore: page < 1000 && offset + limit <= 10000 && result.results.length > limit };
}
