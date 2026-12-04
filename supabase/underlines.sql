-- Freehand underlines. Run once in the Supabase SQL Editor.
CREATE TABLE IF NOT EXISTS underlines (
  id          UUID        PRIMARY KEY,
  page_key    TEXT        NOT NULL,
  page_title  TEXT        NOT NULL DEFAULT '',
  text        TEXT        NOT NULL,
  char_start  INTEGER     NOT NULL,
  char_end    INTEGER     NOT NULL,
  points      JSONB       NOT NULL,
  deleted     BOOLEAN     NOT NULL DEFAULT FALSE,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_underlines_page_key ON underlines (page_key);

-- No auth (personal-use app), same as the notes table
ALTER TABLE underlines ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Allow all" ON underlines FOR ALL USING (true) WITH CHECK (true);
