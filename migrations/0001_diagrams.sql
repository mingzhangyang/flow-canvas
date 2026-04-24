CREATE TABLE IF NOT EXISTS diagrams (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  tags_json TEXT NOT NULL DEFAULT '[]',
  code TEXT NOT NULL,
  config_json TEXT NOT NULL,
  visibility TEXT NOT NULL DEFAULT 'public',
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_diagrams_visibility_updated_at
  ON diagrams (visibility, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_diagrams_title
  ON diagrams (title);
