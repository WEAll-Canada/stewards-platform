-- Commons: uploaded files, and bringing older resources into the Commons.

-- Remember where a copied resource came from, so it's never copied twice.
ALTER TABLE commons_resources ADD COLUMN legacy_source TEXT;
ALTER TABLE commons_resources ADD COLUMN legacy_id INTEGER;
CREATE UNIQUE INDEX idx_commons_resources_legacy ON commons_resources (legacy_source, legacy_id)
  WHERE legacy_id IS NOT NULL;

-- Uploaded files. File details live in commons_files; the bytes are split into
-- chunks under 1 MB because a single database row is limited to about 2 MB.
CREATE TABLE commons_files (
  resource_id INTEGER PRIMARY KEY REFERENCES commons_resources (id) ON DELETE CASCADE,
  file_name TEXT NOT NULL,
  content_type TEXT NOT NULL,
  size_bytes INTEGER NOT NULL,
  chunk_count INTEGER NOT NULL,
  created_at TEXT NOT NULL DEFAULT (strftime('%Y-%m-%dT%H:%M:%SZ', 'now'))
);

CREATE TABLE commons_file_chunks (
  resource_id INTEGER NOT NULL REFERENCES commons_files (resource_id) ON DELETE CASCADE,
  seq INTEGER NOT NULL,
  data BLOB NOT NULL,
  PRIMARY KEY (resource_id, seq)
);

-- Alliance-wide Knowledge Commons items become Central Circle resources.
INSERT OR IGNORE INTO commons_resources
  (circle_id, title, kind, url, summary, body, tags, status, source, created_by,
   created_at, updated_at, legacy_source, legacy_id)
SELECT c.id, k.title,
       CASE WHEN k.url <> '' THEN 'link' ELSE 'document' END,
       k.url, k.summary, k.body_text, k.tags, 'approved', 'member', k.created_by,
       k.created_at, k.created_at, 'knowledge_item', k.id
FROM knowledge_items k
JOIN circles c ON c.slug = 'central';

-- Resources from circle pages become that circle's Commons resources.
INSERT OR IGNORE INTO commons_resources
  (circle_id, title, kind, url, summary, body, tags, status, source, created_by,
   created_at, updated_at, legacy_source, legacy_id)
SELECT r.circle_id, r.title,
       CASE WHEN r.url <> '' THEN 'link' ELSE 'document' END,
       r.url,
       CASE WHEN r.url <> '' THEN r.note ELSE '' END,
       CASE WHEN r.url <> '' THEN '' ELSE r.note END,
       '', 'approved', 'member', r.created_by,
       r.created_at, r.created_at, 'circle_resource', r.id
FROM circle_resources r;
