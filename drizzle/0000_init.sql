CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
  id TEXT PRIMARY KEY,
  mode TEXT NOT NULL,
  mock_id TEXT,
  seed INTEGER,
  blueprint_snapshot_json TEXT NOT NULL,
  resolved_mock_json TEXT,
  relaxed_constraints_json TEXT,
  started_at INTEGER NOT NULL,
  ended_at INTEGER,
  status TEXT NOT NULL,
  current_pointer_json TEXT,
  reading_path TEXT,
  module_timings_json TEXT
);

CREATE TABLE IF NOT EXISTS responses (
  id TEXT PRIMARY KEY,
  session_id TEXT NOT NULL REFERENCES sessions(id) ON DELETE CASCADE,
  item_id TEXT NOT NULL,
  item_version INTEGER NOT NULL,
  content_hash TEXT NOT NULL,
  task_type TEXT NOT NULL,
  question_id TEXT,
  answer_json TEXT NOT NULL,
  correct INTEGER,
  time_ms INTEGER NOT NULL,
  changes INTEGER NOT NULL,
  origin TEXT NOT NULL DEFAULT 'app',
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS grades (
  id TEXT PRIMARY KEY,
  response_id TEXT NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
  cache_key TEXT NOT NULL,
  status TEXT NOT NULL,
  rubric_score INTEGER,
  result_json TEXT,
  model TEXT NOT NULL,
  prompt_version TEXT NOT NULL,
  latency_ms INTEGER NOT NULL,
  tokens_in INTEGER NOT NULL,
  tokens_out INTEGER NOT NULL,
  raw_response TEXT,
  error_message TEXT,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS audio (
  id TEXT PRIMARY KEY,
  response_id TEXT NOT NULL REFERENCES responses(id) ON DELETE CASCADE,
  path TEXT NOT NULL,
  mime TEXT NOT NULL,
  duration_ms INTEGER NOT NULL,
  rms_stats_json TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE TABLE IF NOT EXISTS review_queue (
  item_id TEXT PRIMARY KEY,
  task_type TEXT NOT NULL,
  due_at INTEGER NOT NULL,
  interval_days INTEGER NOT NULL,
  streak INTEGER NOT NULL,
  last_reviewed_at INTEGER
);

CREATE TABLE IF NOT EXISTS item_reports (
  id TEXT PRIMARY KEY,
  item_id TEXT NOT NULL,
  note TEXT NOT NULL,
  created_at INTEGER NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_responses_session_id ON responses(session_id);
CREATE INDEX IF NOT EXISTS idx_grades_response_id ON grades(response_id);
CREATE INDEX IF NOT EXISTS idx_grades_cache_key ON grades(cache_key);
CREATE INDEX IF NOT EXISTS idx_audio_response_id ON audio(response_id);
