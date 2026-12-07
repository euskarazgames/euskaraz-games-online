CREATE TABLE IF NOT EXISTS studio_runs (id INTEGER PRIMARY KEY AUTOINCREMENT, game TEXT NOT NULL, role TEXT NOT NULL, output TEXT NOT NULL, created_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP, review_status TEXT NOT NULL DEFAULT 'pending' CHECK(review_status IN ('pending','approved','rejected')));
CREATE INDEX IF NOT EXISTS studio_runs_game_date ON studio_runs(game,created_at);
