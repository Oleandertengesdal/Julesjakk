-- The named opening of each game with moves (see docs/ARCHITECTURE.md#openings).
-- opening_checked_ply is the number of moves when the game was last classified: NULL means never,
-- and a game is classified again only when its number of moves changes. A game whose moves match no
-- named position keeps opening_eco and opening_name NULL.
-- opening_name has been in the schema since V1 but was never filled; it is reused, with room for the longest name.
ALTER TABLE game ADD COLUMN opening_eco VARCHAR(3);
ALTER TABLE game ALTER COLUMN opening_name TYPE VARCHAR(200);
UPDATE game SET opening_name = NULL WHERE opening_name IS NOT NULL;
ALTER TABLE game ADD COLUMN opening_checked_ply INTEGER;
ALTER TABLE game ADD CONSTRAINT ck_game_opening_eco CHECK (opening_eco IS NULL OR opening_eco ~ '^[A-E][0-9]{2}$');
ALTER TABLE game ADD CONSTRAINT ck_game_opening_pair CHECK ((opening_eco IS NULL) = (opening_name IS NULL));
CREATE INDEX ix_game_opening_name ON game (opening_name) WHERE opening_name IS NOT NULL;
