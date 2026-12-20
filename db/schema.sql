-- Assembly360 2.0 — fresh Neon database schema
-- Run this file ONCE in the SQL Editor of the NEW Neon project.
-- Content is stage-based. No class_no column is used for managed content.

CREATE TABLE IF NOT EXISTS assembly_content_thoughts (
  id BIGSERIAL PRIMARY KEY,
  stage_code TEXT NOT NULL CHECK (stage_code IN ('foundational','preparatory','middle','secondary')),
  language_code TEXT NOT NULL CHECK (language_code IN ('en','hi','sa')),
  subject TEXT NOT NULL DEFAULT 'General',
  thought TEXT NOT NULL,
  source_name TEXT,
  source_url TEXT,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected')),
  content_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  UNIQUE(stage_code, language_code, content_hash)
);

CREATE TABLE IF NOT EXISTS assembly_content_vocabulary (
  id BIGSERIAL PRIMARY KEY,
  stage_code TEXT NOT NULL CHECK (stage_code IN ('foundational','preparatory','middle','secondary')),
  language_code TEXT NOT NULL CHECK (language_code IN ('en','hi','sa')),
  subject TEXT NOT NULL DEFAULT 'General',
  word TEXT NOT NULL,
  meaning TEXT NOT NULL,
  example_sentence TEXT NOT NULL,
  source_name TEXT,
  source_url TEXT,
  approval_status TEXT NOT NULL DEFAULT 'pending' CHECK (approval_status IN ('pending','approved','rejected')),
  content_hash TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  reviewed_at TIMESTAMPTZ,
  UNIQUE(stage_code, language_code, subject, content_hash)
);

CREATE INDEX IF NOT EXISTS assembly_thoughts_review_idx ON assembly_content_thoughts(approval_status, stage_code, language_code, created_at DESC);
CREATE INDEX IF NOT EXISTS assembly_words_review_idx ON assembly_content_vocabulary(approval_status, stage_code, language_code, created_at DESC);
CREATE INDEX IF NOT EXISTS assembly_thoughts_public_idx ON assembly_content_thoughts(stage_code, language_code, approval_status);
CREATE INDEX IF NOT EXISTS assembly_words_public_idx ON assembly_content_vocabulary(stage_code, language_code, subject, approval_status);

CREATE TABLE IF NOT EXISTS daily_news (
  edition_date DATE NOT NULL,
  state TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('English','Hindi')),
  payload JSONB NOT NULL,
  refreshed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (edition_date, state, language)
);
CREATE INDEX IF NOT EXISTS daily_news_state_language_idx ON daily_news(state, language, edition_date DESC);

CREATE TABLE IF NOT EXISTS daily_news_staging (
  run_id BIGINT NOT NULL,
  edition_date DATE NOT NULL,
  state TEXT NOT NULL,
  language TEXT NOT NULL CHECK (language IN ('English','Hindi')),
  payload JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (run_id, edition_date, state, language)
);

CREATE TABLE IF NOT EXISTS assembly_news_refresh_jobs (
  id BIGSERIAL PRIMARY KEY,
  trigger_type TEXT NOT NULL CHECK (trigger_type IN ('automatic','manual')),
  status TEXT NOT NULL CHECK (status IN ('running','succeeded','partial','failed')),
  edition_date DATE NOT NULL,
  window_start TIMESTAMPTZ NOT NULL,
  window_end TIMESTAMPTZ NOT NULL,
  states_expected INTEGER NOT NULL DEFAULT 72,
  states_completed INTEGER NOT NULL DEFAULT 0,
  languages_expected INTEGER NOT NULL DEFAULT 2,
  languages_completed INTEGER NOT NULL DEFAULT 0,
  stories_saved INTEGER NOT NULL DEFAULT 0,
  error_details JSONB NOT NULL DEFAULT '[]'::jsonb,
  started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  completed_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS assembly_news_refresh_jobs_started_idx ON assembly_news_refresh_jobs(started_at DESC);
CREATE UNIQUE INDEX IF NOT EXISTS assembly_news_one_active_job_idx ON assembly_news_refresh_jobs((status)) WHERE status = 'running';

CREATE TABLE IF NOT EXISTS assembly_admin_audit (
  id BIGSERIAL PRIMARY KEY,
  action TEXT NOT NULL,
  item_type TEXT NOT NULL,
  item_id BIGINT,
  actor TEXT NOT NULL DEFAULT 'admin',
  details JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS assembly_admin_audit_created_idx ON assembly_admin_audit(created_at DESC);
