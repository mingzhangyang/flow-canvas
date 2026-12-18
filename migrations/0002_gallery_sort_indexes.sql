-- FC4.2: indexes for the public gallery's "Newest" and "Name" sorts, so a
-- page is read in index order instead of sorting every public row.
-- The expressions match ORDER in src/server/database.ts exactly; SQLite only
-- uses an expression index when the ORDER BY term is written the same way.
CREATE INDEX IF NOT EXISTS idx_diagrams_visibility_created_at
  ON diagrams (visibility, created_at DESC, id DESC);

CREATE INDEX IF NOT EXISTS idx_diagrams_visibility_lower_title
  ON diagrams (visibility, lower(title), id);
