-- The token that replaced this one. While the successor is unused, the browser may never have received it
-- (a phone locked or a page reloaded mid-refresh), so the replaced token may be exchanged once more; see
-- RefreshTokens. NULL for the newest token, and for tokens replaced before this migration.
ALTER TABLE refresh_token ADD COLUMN successor_id BIGINT REFERENCES refresh_token (id) ON DELETE SET NULL;
CREATE INDEX ix_refresh_token_successor ON refresh_token (successor_id);
