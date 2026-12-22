-- A player can leave a tournament that is under way (tournament_participant.withdrawn). Their games that
-- were never played become walkovers: the pairing gets a result, but no game is finished and no rating
-- changes. UNPLAYED is the pairing of two players who have both left: nobody gets anything for it.
ALTER TABLE tournament_pairing DROP CONSTRAINT ck_tournament_pairing_result;
ALTER TABLE tournament_pairing ADD CONSTRAINT ck_tournament_pairing_result
    CHECK (result IS NULL OR result IN ('WHITE_WIN', 'BLACK_WIN', 'DRAW', 'BYE', 'UNPLAYED'));
