-- Accuracy is computed on the server with Lichess's method (see docs/ARCHITECTURE.md#accuracy-and-estimated-rating).
-- Rows saved before this migration hold the browser's plain-average numbers: scoring_version 1 marks them,
-- and the application re-scores them from their stored per-move evaluations at start-up.
ALTER TABLE game_analysis ADD COLUMN scoring_version SMALLINT NOT NULL DEFAULT 1;
ALTER TABLE game_analysis ALTER COLUMN scoring_version SET DEFAULT 2;

-- White-POV evaluation of the first position, for games that did not start from the usual setup.
-- NULL means the usual start, which Lichess values at +0.15.
ALTER TABLE game_analysis ADD COLUMN start_cp INTEGER;
ALTER TABLE game_analysis ADD CONSTRAINT ck_game_analysis_start_cp CHECK (start_cp IS NULL OR start_cp BETWEEN -100000 AND 100000);

CREATE INDEX ix_game_analysis_scoring_version ON game_analysis (scoring_version) WHERE scoring_version < 2;
