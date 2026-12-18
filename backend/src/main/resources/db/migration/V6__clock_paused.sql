-- Whose clock was running when the phone paused it, so a reloaded phone can resume the right side
-- (docs/ARCHITECTURE.md#chess-clock). NULL while a clock runs, before it starts and after it stops.
ALTER TABLE game_clock ADD COLUMN paused VARCHAR(5);
ALTER TABLE game_clock ADD CONSTRAINT ck_game_clock_paused CHECK (paused IS NULL OR paused IN ('WHITE', 'BLACK'));
ALTER TABLE game_clock ADD CONSTRAINT ck_game_clock_running_or_paused CHECK (running IS NULL OR paused IS NULL);

-- Black's starting time when it differs from White's (armageddon: 5/4). NULL means the same as initial_ms.
ALTER TABLE game_clock ADD COLUMN black_initial_ms INTEGER;
