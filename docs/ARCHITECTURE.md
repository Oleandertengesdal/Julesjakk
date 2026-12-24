# Architecture

This document explains how Sjakkportal is put together and why. For endpoints and error codes see
[API_AND_ERRORS.md](API_AND_ERRORS.md); for the security design see [SECURITY.md](SECURITY.md).

## Overview

```mermaid
flowchart TB
  subgraph Browser["Browser (phone, laptop, TV)"]
    UI["React 19 SPA"]
    Worker["Stockfish 19 WASM<br/>Web Worker"]
  end
  subgraph Backend["Spring Boot (one instance)"]
    REST["REST controllers"]
    WS["STOMP broker /ws"]
    Services["Game, rating, tournament,<br/>stats, import services"]
    Engine["Pure engines:<br/>Elo, pairings, brackets, standings"]
    Pub["LiveUpdatePublisher<br/>(after commit, 1 thread)"]
  end
  DB[("PostgreSQL 16")]

  UI -- "fetch /api (JSON)" --> REST
  UI <-- "WebSocket" --> WS
  UI <--> Worker
  REST --> Services --> Engine
  Services --> DB
  Services -- "events" --> Pub --> WS
```

The design follows three rules.

1. **The server holds the truth; the browser does the expensive work.** All rules that affect other people are enforced on the server:
   - move legality;
   - who may confirm a result;
   - ratings;
   - tournament progression.

   Engine analysis is the exception. It costs CPU and changes nothing for anyone else, so it runs on
   the viewer's device and only the summary is stored. The server validates its shape.
2. **Pure logic is separate from persistence.** Elo, Swiss pairing, Berger tables, brackets, arena
   scoring and standings are plain Java classes with no Spring or database dependencies, under
   `rating/` and `tournament/engine/`. They are tested exhaustively on their own. The services load
   state, call them and store the result.
3. **One instance is enough, and the code may assume it.** A family generates a handful of requests a
   minute. The STOMP broker and the rate-limit buckets are in memory. Scaling out would need a
   shared broker and a shared rate-limit store, and this document notes each such place.

### Backend packages

| Package | Responsibility |
|---------|----------------|
| `auth`, `security` | Login, registration, refresh-token rotation, password policy, JWT, request guards, security headers |
| `invite`, `admin` | Invite codes, admin operations, bootstrap admin, request diagnostics |
| `user` | Profiles, name and username changes, linked Lichess/Chess.com usernames |
| `game` | Game lifecycle, live move entry, confirmations, analysis storage |
| `chess` | Wrapper around the chess library: PGN/FEN parsing, legality, SAN/UCI |
| `rating` | Elo maths and per-category ratings |
| `tournament` (+ `engine`) | Tournament lifecycle and the pure pairing/bracket/standings engines |
| `live` | WebSocket config, TV selection, broadcasting |
| `importer` | Lichess/Chess.com link parsing and fetching |
| `stats` | Leaderboards, family records, player statistics, badges, matchup forecasts |
| `opening` | The opening book, naming each game's opening, opening statistics |
| `hosting` | Keeping the free Render server awake in chosen hours ([holidays](DEPLOYMENT.md#christmas-holidays)) |
| `common` | Error catalog, problem responses, trace ids, sanitising, audit log |

### Frontend structure

| Folder | Contents |
|--------|----------|
| `src/lib` | API client (token refresh, error mapping, cold-start waiting), auth context, STOMP client, formatting |
| `src/analysis` | UCI protocol, engine driver, evaluation maths, analysis hooks |
| `src/components` | Board, evaluation bar, dialogs, posters, podium, game lists, result bars, layout, error screens, wake banner |
| `src/pages` | One file per route; heavier pages are loaded on demand |

## Data model

Flyway owns the schema (`backend/src/main/resources/db/migration`); Hibernate only validates it
(`ddl-auto: validate`). The main tables:

| Table | Notes |
|-------|-------|
| `app_user` | Role, `managed` flag (no login), BCrypt hash, `token_version` (bumped to revoke all access tokens), linked online usernames (unique, case-insensitive) |
| `player_rating` | One row per user and category (BLITZ, RAPID, CLASSICAL): rating, rated-game count |
| `rating_history` | Every rating change, with game and category |
| `game_clock` | The chess clock of a live game: both players' remaining time, which side runs, a sequence number and when it was last pressed |
| `game` | Players, status, result, category, time control, PGN, `registered_by`, `confirmed_by`, `client_request_id` (idempotency), `external_id` (imports), tournament pairing and stage |
| `game_move` | Moves of live-entered games, one row per ply |
| `game_analysis` | Saved Stockfish summary (accuracies, per-move grades as JSONB) |
| `tournament`, `tournament_participant`, `tournament_round`, `tournament_pairing` | Tournament state; pairings record who advanced and when |
| `invite_code`, `invite_redemption` | Codes, limits and who used them |
| `refresh_token`, `password_reset_token` | SHA-256 hashes only, with family ids for reuse detection |
| `audit_log` | Security-relevant actions (logins, resets, admin changes, confirmations) |

Badges are computed from games when a profile is read rather than stored, so they can never disagree with the history.

## Game lifecycle

```mermaid
stateDiagram-v2
  [*] --> PENDING: player registers a result
  [*] --> FINISHED: admin registers a result
  [*] --> LIVE: live entry started
  [*] --> SCHEDULED: tournament creates a pairing
  SCHEDULED --> LIVE: start move entry
  SCHEDULED --> PENDING: player reports result
  SCHEDULED --> FINISHED: admin reports result
  LIVE --> PENDING: finished or checkmate (player)
  LIVE --> FINISHED: finished (admin)
  LIVE --> ABORTED: abort
  PENDING --> FINISHED: opponent or admin confirms
  PENDING --> REJECTED: opponent rejects / reporter withdraws
  FINISHED --> FINISHED: admin corrects the result
  FINISHED --> ANNULLED: admin annuls
  FINISHED --> [*]
  ANNULLED --> [*]
  REJECTED --> [*]
  ABORTED --> [*]
```

- **Ratings move exactly once**, when a game becomes FINISHED. The same transaction then hands the
  game to the tournament service (`GameFinishedEvent`, handled synchronously), so a confirmed
  tournament game and its effect on the tournament commit together or not at all.
- **The reporter cannot confirm their own result** (`CHESS-GAME-008`). An admin's registration is
  final at once.
- **Imported games** go straight to FINISHED and are never rated.
- **Idempotency.** `POST /api/games` accepts an `Idempotency-Key` header. A repeated submission with the same key
  returns the original game instead of creating a second one, so a double tap or a retry on a bad
  connection is harmless.
- **Live move entry** uses optimistic concurrency at the level of the position. Each move carries `expectedPly`.
  If two phones enter a move for the same position, the second gets `CHESS-GAME-005` and reloads.
- **Moves do not wait for the network.** `lib/useMoveEntry.ts` puts a move on the board at once and sends
  it in the background, one at a time and in order, so moves can be entered faster than the server answers.
  Live updates older than the phone's own moves are ignored. If the server refuses a move, that move and
  everything after it is taken off, the reason is shown and the game is fetched again. A move that no live
  update has confirmed after 2.5 seconds also makes the page fetch the game.

## Live updates

```mermaid
sequenceDiagram
  participant P as Phone (enters move)
  participant API as REST controller
  participant S as GameService
  participant DB as PostgreSQL
  participant L as LiveUpdatePublisher
  participant B as STOMP broker
  participant TV as TV / spectators

  P->>API: POST /api/games/42/moves {move, expectedPly}
  API->>S: move()
  S->>DB: lock game row, validate, insert move
  S-->>L: GameChangedEvent
  API-->>P: 200 MoveResponse
  Note over S,DB: transaction commits
  L->>L: (after commit, on its single thread)
  L->>S: load fresh GameView
  L->>B: /topic/games/42, /topic/tv
  B-->>TV: MESSAGE
```

- **Topics:**
  - `/topic/games/{id}`: a game page;
  - `/topic/tv`: what TV mode should show;
  - `/topic/tournaments/{id}`: standings and pairings;
  - `/topic/games/0`: a short notice when any game starts, ends or is confirmed. No game has id 0. Open pages
    use it to fetch what is waiting for their own user (`/api/games/pending`, `/api/games/next`).
- **After commit only.** A change that rolls back is never broadcast.
- **One background thread.** The request does not wait for broadcasting, and updates for a game
  arrive in the order they happened.
- **Messages are complete views, not diffs** (except the notices on `/topic/games/0`). A client that missed one message is still correct after the next.
- **Authentication.** The browser's STOMP CONNECT frame carries `Authorization: Bearer <access token>`.
  The handshake itself is allowed only from configured origins.
- **Reconnects.** The client reconnects every 3 seconds after a drop and subscribes again. Heartbeats
  every 10 seconds detect dead connections, and also count as traffic, which keeps a free Render
  instance awake while a TV is showing a game.
- **TV selection**, in priority order:
  1. the featured game while it is live;
  2. a live game that ended less than 10 seconds ago, so the result is seen before the TV moves on
     (the page asks again when `holdMs` has passed; results typed in afterwards don't count);
  3. the most recently active live game;
  4. the featured game after it ends;
  5. the latest finished game.

![TV mode following a live game](images/tv-mode.png)

*TV mode.* It subscribes to `/topic/tv`, so it switches by itself when a new game starts. The
evaluation bar on the left comes from Stockfish running on the TV's own browser.

*Scaling note:* the simple in-memory broker means all WebSocket clients must reach the same
instance. Several instances would need a STOMP relay (RabbitMQ, ActiveMQ).

## Stockfish in the browser

```mermaid
flowchart LR
  Page["Match page"] -->|"useGameAnalysis"| Driver["EngineDriver<br/>(queue, FEN check, timeouts)"]
  Driver -->|"postMessage UCI"| W["Web Worker<br/>stockfish-19-lite-single.js"]
  W -->|"info / bestmove"| Driver
  Driver --> Eval["evaluation.ts + accuracy.ts<br/>grades, accuracy"]
  Eval -->|"PUT /api/games/{id}/analysis<br/>per-move evaluations"| API["API: AccuracyCalculator<br/>re-scores and stores"]
```

- **The build.**
  - The single-threaded "lite" build (about 1.8 MB of WASM) is copied from the `stockfish` npm package into
    `public/stockfish/` by `scripts/copy-engine.mjs` on `npm install`.
  - It needs no `SharedArrayBuffer`, so no COOP/COEP headers. If the page *is* cross-origin isolated,
    the multi-threaded build is used instead.
- **The driver.**
  - `EngineDriver` speaks UCI: `uci` → `isready` → `setoption name MultiPV value n` → `position fen …` → `go depth d`.
  - It serialises requests through a queue, so one worker serves the whole page.
  - `evaluate()` gives one position's best move and score, and the runner-up (the game analysis, depth 14, two lines).
  - `analyse()` streams the top lines (MultiPV, up to 5) after every completed depth, and can be
    cancelled: a cancelled search sends `stop`, reports nothing more, and the next one starts at once.
    The *Stockfish* switch uses three lines to depth 18, shown at most every 180 ms.
  - It rejects malformed FEN before it reaches the engine, and answers checkmate and stalemate itself.
  - Its tests run against the real Node build of the same engine.
- **Accuracy and average loss** are computed as described in
  [Accuracy and estimated rating](#accuracy-and-estimated-rating).
- **Grades**, by win% given away (on the same capped scale as accuracy; Lichess's thresholds):

  | Win% lost | Grade |
  |-----------|-------|
  | ≥ 15 | blunder |
  | ≥ 10 | mistake |
  | ≥ 5 | inaccuracy |
  | ≥ 2 | good |
  | < 2 | excellent |

  The engine's own move is *best*, and two kinds of best move get more (`classifyMove`):

  - *brilliant*: a real sacrifice. A piece goes where the opponent can win at least two pawns' worth,
    counting the whole exchange on that square, and the mover still stands at ≥ 50 % in a game that was
    not already won (the second-best move is under 92 %).
  - *great*: the only good move. The second-best move is at least 10 points worse, and the move is not just
    taking back.

  Moves that follow a named opening are *theory* (BOOK), unless they lose something. The server marks
  those, since it has the opening list.
- **The review keeps still.** The evaluation bar, the explanation, the engine's lines and the buttons each
  have their own room whether or not there is anything in them, so the board never moves or changes size.
  The bar keeps the last evaluation until the next one is ready.
- **Explanations.** Selecting a graded move shows a short note built from the saved analysis: the
  evaluation before and after, the opponent's best reply (when it mates or takes a piece), a mate or
  capture the better move had, and the better move itself, which is also drawn as a green arrow.
- **Own variations.** On a finished game's board anyone can move the pieces. The game's own next move
  follows the game; any other legal move starts a variation, and Stockfish analyses it live. Tapping
  one of the engine's lines plays its first move. The game itself never changes; *Tilbake til partiet*
  or Escape returns to it.
- **The *Stockfish* switch** on live and finished games shows the evaluation, the depth reached and
  the top three lines in normal notation, with an arrow for each first move. It runs on the viewer's
  device and only while it is switched on. On a live game the lines are for watching: they cannot be
  played on the real board. For fair play the two players do not get the switch while their game is live,
  not even an admin who is playing; everyone else, admins included, does. Once the game is over, the
  players get the full analysis like everyone else. This is a courtesy in the interface, not a
  security boundary: Stockfish runs in the browser, and a player could always open it elsewhere.
- **TV mode** keeps its single-line evaluation bar (E).

![A finished game with its analysis](images/game-analysis.png)

*The saved analysis of a game.* The grade of the move sits on the board and in the list; below are the
win-chance graph with the moves that mattered, each side's accuracy, and the moves counted by grade.

## Accuracy and estimated rating

**Accuracy** follows Lichess's own code exactly (lila `AccuracyPercent.gameAccuracy` and scalachess
`WinPercent`), so the numbers mean the same as on Lichess:

- Evaluations are capped at ±10 pawns, and a mate counts as the cap. So the win chance is
  `50 + 50·(2/(1+e^(−0.00368208·cp)) − 1)`, between about 2.5 % and 97.5 %.
- A move's accuracy is `103.1668·e^(−0.04354·Δwin%) − 3.1669 + 1`, kept between 0 and 100, and 100
  when the mover lost nothing. The +1 is Lichess's allowance for imperfect analysis.
- A side's game accuracy is the average of two means of its move accuracies:
  - **volatility-weighted:** each move weighs the standard deviation of the win chance in a window
    around it (window of 2–8 positions, by game length; weights kept between 0.5 and 12). Moves in
    sharp positions count more than shuffling in a dead-equal one;
  - **harmonic:** this is what makes a single blunder expensive. A plain average lets twenty easy
    moves hide one disaster.
- The starting position counts as +0.15, as on Lichess; a game from a set-up position uses the engine's
  evaluation of it (`startCp`).
- Average centipawn loss is centipawns lost per move, each capped at 10 pawns.

The first version of Sjakkportal used a plain average with mates as 100 %. That inflated accuracy
badly: a game with one game-losing blunder could still score 87 % (Lichess's method gives 50 %).

**The server computes the numbers.** The browser sends the per-move evaluations; `AccuracyCalculator`
grades every move that was not the engine's own choice and computes accuracy and loss itself. Accuracy
and loss sent by a browser are ignored. The browser has the same code (`analysis/accuracy.ts`) to show
numbers before saving. Both are tested against the same vectors (`accuracy-vectors.json`), produced by a
line-by-line port of Lichess's code (`docs/accuracy-reference.py`).

**Re-scoring.** `game_analysis.scoring_version` records the method. At start-up `AnalysisRescorer`
re-scores every row with an older version from its stored per-move evaluations, one row per short
transaction, so the statistics and badges move to the new numbers by themselves.

**Estimated rating** ("Spilte som") is a rough guide, computed in the browser:

1. Game accuracy is turned into a rating along a piecewise-linear curve: 50 % → 600, 60 % → 850,
   70 % → 1150, 80 % → 1500, 85 % → 1700, 90 % → 1950, 95 % → 2250, 100 % → 2550. The anchors follow
   published comparisons of accuracy and rating at similar engine depth. GM Larry Kaufman found that
   on Chess.com one accuracy point is worth roughly 93–97 rating points; the curve is gentler at the top.
2. One game is weak evidence, so the figure is blended with the player's rating before the game
   (1200 when unrated): `rating + w·(figure − rating)`, with `w = moves / (moves + 25)`. A 25-move game
   counts half, a 75-move game three quarters.
3. It is withheld below ten moves of the player, kept between 100 and 2700, and rounded to 25.

So a 1200 player's flawless 25-move game reads 1875, not 2600; an 80 % game over 40 moves reads 1375. A single game can never put a
family player at master strength; a long, clean game moves the estimate a long way.

## Chess clock

A phone at the board can act as the chess clock (`/matches/{id}/klokke`). Its time shows on the game
page and on the TV.

- **The phone is authoritative.** The clock runs on the phone, so it keeps working through a bad
  connection. After every press, pause or resume, the phone sends a snapshot to
  `PUT /api/games/{id}/clock`: `whiteMs`, `blackMs`, `running` (`WHITE`, `BLACK` or none), `paused`
  (whose clock was running when it was paused, so a reloaded phone can resume the right side) and an
  increasing `sequence`. The snapshot is worked out when it is sent, not when the button was
  pressed, so a retry never credits the delay to the running side.
- **Time base.** The phone measures with the wall clock (`Date.now()`), not `performance.now()`,
  which some phones stop while the screen is locked. It keeps the screen awake while the clock is
  open, asking again whenever the page becomes visible, and keeps its state in `localStorage`, so a
  reload continues from the newest of its own state and the server's.
- **Latest wins.** The server stores a snapshot only if its sequence is higher than the stored one
  (`ON CONFLICT … WHERE game_clock.sequence < EXCLUDED.sequence`). A delayed or repeated snapshot is
  refused with `CHESS-GAME-005`; the phone drops it, because a newer one is already on its way. Other
  failures are retried every two seconds, and the phone shows that the clock is not saved yet.
- **Viewers count down without trusting their own clock.** Every game view carries `clock.updatedAt`
  and `clock.serverNow`, both read from the database's clock (`clock_timestamp()`). A viewer computes the running side's remaining time as
  `ms − (serverNow − updatedAt) − (time since the view arrived)`. So a TV whose clock is minutes off
  still shows the right time.
- **Each press is broadcast** on `/topic/games/{id}` and `/topic/tv`, like a move.
- **Who may press.** The two players and admins, only while the game is LIVE and only if it has a time
  control. Clock presses are not rate-limited: a bullet game can need several per second.
- **When the game ends.** As soon as a game leaves LIVE, the server stops its clock and books the
  time used since the last press, so the stored clock shows the time at the end. When a flag falls,
  the phone offers to register a loss on time (`TIMEOUT`); it never does so on its own. If the side
  that would win has only its king left, the server records a draw instead (FIDE 6.9).
- **Starting over.** When a tournament game is aborted or its result rejected, its clock is deleted
  together with its moves, so the replay starts with full time.
- **Increment.** Fischer increment, added to a player's time when they press after their move.
- **A press counts when the finger lands** (`pointerdown`), not on `click`. A browser makes no click when the
  finger slides a little or another finger is resting on the screen, which is how people hit a clock. Clicks
  are used only for the keyboard and screen readers. The same half twice within 0.3 s is one hand. Scrolling,
  zooming, pull-to-refresh and long-press menus are off on the clock face.
- **What a press means.** The first one, on either half, starts White's clock. During a pause, a press on
  either half carries on with the same player to move. A press by the player who is not to move does nothing,
  and says whose turn it is. "Angre" takes back the last press as if it had never happened: the time since
  then has run for the player who pressed.
- **Two phones on one game** show the same clock: a snapshot from the other phone with a higher `sequence`
  replaces this one's. A game that is ended elsewhere closes the clock.
- **Ending the game from the clock.** "Ferdig" stops the clock and asks who won. With no moves entered there
  is no position to check a claim of checkmate or stalemate against, so the players' word counts, as it does
  for a game registered afterwards; when moves were entered, the position decides.

## Elo ratings

Every player has three independent ratings: blitz, rapid and classical. A game's category comes from
its time control `minutes+increment`, by Lichess's rule (Chess.com estimates the same way): the estimated
length is `seconds + 40 × increment`. With unequal times (`5/4`, armageddon) the longer one counts.

| Estimated seconds | Category | Examples |
|-------------------|----------|----------|
| < 480 | blitz (bullet counts as blitz: there is no bullet rating) | 1+0, 3+2, 5+3, 7+0 |
| 480–1499 | rapid | 8+0, 5+5, 10+0, 15+10 |
| ≥ 1500, or no clock | classical | 25+0, 30+0, 25+10, 45+15 |

Games keep the category they were registered with; the rule applies to games registered after it
changed (18 Dec 2026; before that it was `minutes + increment`, under 10 blitz, under 60 rapid).

If the client sends both a category and a time control and they disagree, the game is refused (`CHESS-GAME-009`).

**Expected score** of A against B:

```
E_A = 1 / (1 + 10^((R_B − R_A) / 400))
```

**K-factor**: 40 for a player's first 20 rated games in that category, then 20, and 10 at 2400+.

**Change**: `ΔR = K · (S − E)`, where S is 1, ½ or 0.

- **Rounding.** Changes are rounded half away from zero (Java's `Math.round` would round −2.5 to −2,
  making losses slightly smaller than gains).
- **Zero sum.** With equal K the exchange is exactly zero-sum: Black's change is the negation of
  White's, avoiding floating-point drift.
- **Floor.** Ratings never drop below 100.
- **Starting rating.** Every rating starts at 1200.
- **Stakes** shown before a game are the same formula evaluated for S = 1, ½ and 0.

**Win/draw/loss forecast** (matchups, stakes). Elo predicts only an expected score, so the draw
probability is modelled as a fixed share of the contested mass:

```
P(draw)  = 2 · 0.2 · min(E, 1 − E)
P(win)   = E − P(draw) / 2
P(loss)  = 1 − P(win) − P(draw)
```

This keeps `P(win) + ½·P(draw) = E` exactly, gives equal players a 20 % draw chance, and can never
produce a negative probability.

**Concurrency.** Rating rows for both players are locked in user-id order before reading, so two
confirmations involving the same player never interleave and never deadlock.

## Result corrections

An admin can correct the result of a FINISHED game, or annul it
(`POST /api/admin/games/{id}/correct` and `/annul`). Both need a reason of up to 300 characters.

- **Ratings are recomputed by replay.** Elo depends on order: changing one result changes every
  later game's expected score in that category. So the correction replays every FINISHED, rated
  game of the category in its original rating order (the first `rating_history` row of each game).
  It writes a fresh rating history with the original timestamps and new rating changes on each
  game. It then rebuilds `player_rating`. The result is exactly what the ratings would have been if
  the right result had been registered from the start, which a test checks against a parallel family.
  Other categories are not touched. An unrated game is corrected without any replay.
- **Locking.** The replay locks `player_rating` and then `rating_history` in exclusive mode, so no
  confirmation can rate a game in the middle of a replay. A replay reads every rated game in the
  category, which is cheap at a family's scale.
- **An annulled game** gets status ANNULLED. It keeps its moves, is removed from the TV, and no
  longer counts in ratings, statistics, streaks or badges.
- **Tournament games:**
  - **Knockout:** a result decides who goes through, and later rounds may already be paired. So
    neither correction nor annulment is allowed (`CHESS-GAME-010`).
  - **Round-robin and Swiss:** the result is updated in the pairing and the standings recomputed.
    Annulling is refused, because the round would be left with a hole.
  - **Arena:** both are allowed, and the standings recomputed.
- **Checks.** If the game has moves and they end in checkmate or stalemate, the new result must
  agree with the board (`CHESS-PGN-004`).
- **Visible to everyone.** The game page shows who corrected or annulled the game, when, and why.
  The audit log records `GAME_CORRECTED` or `GAME_ANNULLED` with the old and new result and the reason.

## Openings

Every game with moves is named after its opening, so the family can see which openings they play and
how they go.

**The book.** `backend/src/main/resources/openings/openings.tsv` is the
[Lichess chess-openings](https://github.com/lichess-org/chess-openings) list (CC0): about 3,860 named
lines, each with an ECO code (A00–E99), a name such as `Sicilian Defense: Najdorf Variation` and its
moves. `OpeningBook` loads it at start-up and plays every line out to a position key: the board, the
side to move and castling rights, without the en passant square, so transpositions land on the same
entry.

**Naming a game.** `OpeningClassifier` walks the game's positions (up to move 30) and keeps the deepest
one that is in the book. That gives the most specific name, also when the players left the book early
and came back to a known position. The family is the part of the name before the colon
(`Sicilian Defense`); each family's own page uses the entry named exactly like the family, with the
shortest line, as its starting position.

**When it runs.** The classifier listens for `GameChangedEvent` and runs in the same transaction as the
change, so a finished, imported or live game is named as soon as its moves change. `opening_checked_ply`
records how many plies were looked at, so a game is not classified twice for the same moves.
`OpeningBackfill` names older games at start-up, one transaction per game. Games from a custom starting
position are skipped, since the book only covers the normal start.

**Statistics.** `OpeningService` groups finished games by family for the *Åpninger* page and each
opening's own page: games, results for White and Black, the variations played and who plays it. Player
profiles show each player's most played openings as White and as Black. The frontend translates the
common family names to Norwegian (`lib/openings.ts`) and keeps the English name underneath, which is
what players will meet on Lichess and in books.

## Design

The whole site is the green table the board stands on: deep green for the room, lighter greens for what
lies on it, ivory text, and brass for the main action and for honours. Red is only for "live" and losses,
mint for gains, and ice blue for the engine. The boards are birch and walnut. The boldness is kept for the
tournaments: each gets its own coloured cloth and a big piece that says what kind of tournament it is
(`components/Poster.tsx`). The tokens live in `frontend/src/index.css` (`@theme`), and shared pieces in
`components/ui.tsx`.

- **Motion says that something happened**: keys sink when pressed, the marker under the menu and in the tabs
  slides to the choice, a grade lands on the board, bars grow to their length, and a winner gets confetti once.
  Nothing moves for those who have asked their device for less motion.
- **Questions and confirmations** go through `lib/dialogs.ts` (`confirmDialog`, `promptDialog`, `toast`), not
  the browser's own boxes.
- **Pages you have been to show at once.** `useApi` keeps the last answers in memory and shows them while the
  fresh ones are on their way. They are forgotten when someone signs in or out.
- **Move sounds** are made in the browser (`lib/sound.ts`) and can be turned off per device.

It has to work for grandparents and children alike:

- The base text is 18 px (`html { font-size: 112.5% }`), set in Atkinson Hyperlegible Next, a typeface
  made for low-vision readers. Headings use Schibsted Grotesk.
- Buttons and form fields are at least 48 px high, and the focus ring is a clear brass outline.
- Each player has a colour badge with their initial (`lib/players.ts`; every colour has at least 4.5:1
  contrast with white), so names are quick to find in lists.
- On phones a bottom bar holds the most-used pages (Hjem, Turneringer, Nytt parti, Toppliste) and a *Meny*
  button for the rest. Tablets get a second header row, and screens from 1280 px a single row.
- Text is written in plain Norwegian, and numbers are explained in words where it helps (the
  *Kort fortalt* summary on profiles).

## Tournaments

Lifecycle: **DRAFT** (sign-up) → **ACTIVE** → **FINISHED**, or **CANCELLED**.

- **Rounds and games.** Every pairing creates a SCHEDULED game. Its result goes through the same
  report/confirm rules as any other game. When the game becomes FINISHED, the tournament service
  records the pairing result in the same transaction. Once the round is complete, it creates the next round.
- **The tournament lock.** Every state change locks the tournament row (`SELECT … FOR UPDATE`)
  first. When the last two games of a round are confirmed at the same moment, the next round is
  created exactly once.
- **Going home early.** A player can leave a tournament that is under way, and an admin can take someone out
  (`TournamentService.withdraw`). What they have played counts, and a result waiting for confirmation can still
  be confirmed. Every game they never played is a walkover: the pairing gets a result, the scheduled game is
  called off, and no rating changes.
  - *Round-robin*: the remaining opponents get the point. If both players have left, nobody does (`UNPLAYED`).
  - *Swiss*: they are left out of the pairings from the next round on.
  - *Knockout*: the opponent goes through; in a double elimination the second chance is given away too.
  - *Arena*: no more games can be registered with them.
  - A player with a game in progress must end it first (`CHESS-TOURN-010`), so nobody leaves a lost position to save rating points.

| Format | Engine | Notes |
|--------|--------|-------|
| Round-robin, double round-robin | `RoundRobinScheduler` | Berger tables (circle method). With an odd field a ghost seat gives one bye per round; the double variant repeats with colours swapped |
| Swiss | `SwissPairer` | Depth-first backtracking over the ranking. Hard rules: no rematches, at most one bye each, never the same colour three times in a row. Preferences: equal scores, top half v bottom half, colour balance. Up to 30 rounds |
| Single / double elimination | `EliminationBracket` | Standard seeding (top two seeds can only meet in the final), byes for top seeds. Double elimination has a losers bracket and a grand-final reset |
| Arena | `ArenaScoring` | Players register games freely during the arena window. Win 2, draw 1, loss 0; from the third consecutive win each game scores double until a non-win (which still scores double) |

| Swiss standings | Knockout bracket |
|---|---|
| ![Swiss tournament standings](images/tournament-swiss.png) | ![Knockout bracket with a playoff after a draw](images/tournament-knockout.png) |

**Standings** (all formats except arena): score, then head-to-head among the tied players, then
Buchholz, then Sonneborn-Berger. Players still level share a rank. Points are counted in half-points
internally, so ten draws equal five wins exactly.

**Draws in knockout games.** A bracket match needs a winner, so each knockout tournament chooses a rule:

| Rule | What happens after a drawn game |
|------|---------------------------------|
| `REPLAY` | Play again with colours reversed, until someone wins |
| `BLITZ_PLAYOFF` | Two 5+3 blitz games (colours alternate). If still level, one armageddon game |
| `ARMAGEDDON` | One armageddon game: a draw sends Black through |

An armageddon game has the time control `5/4`: White 5 minutes, Black 4, no increment. White's extra
minute makes up for Black's draw odds. It is unrated, and the phone clock starts each side from its own
time (`game_clock.black_initial_ms`).

The bracket is deterministic: replaying the stored results on the same seeds rebuilds the same state.
That is how it is restored from the database. It is never stored as a graph.

## Concurrency, consistency and failure handling

| Situation | Mechanism |
|-----------|-----------|
| Two people confirm or edit the same game | Game row locked with `PESSIMISTIC_WRITE`; JPA `@Version` as a backstop → `CHESS-GAME-005` / `CHESS-GEN-005` |
| Two moves for the same position | `expectedPly` check under the game lock |
| Concurrent rating updates | Rating rows locked in user-id order |
| Last games of a round confirmed together | Tournament row lock; the next round is created once |
| Invite code used by many at once | A single `UPDATE … SET uses = uses + 1 WHERE uses < max_uses RETURNING` claims a use atomically |
| Same refresh token presented twice | If the successor is unused (its answer was lost), it is replaced; otherwise reuse detection revokes the whole token family |
| Broadcast fails | Logged; the next change sends a full view again |
| Server asleep (free hosting) | The browser waits for `/api/ping`, repeats reads, and asks the user to press write buttons again (`CHESS-CLIENT-004`) |

## Error handling and tracing

Every error is an RFC 9457 problem document with a stable code from the catalog in
`common/error/ErrorCode.java`, documented in [API_AND_ERRORS.md](API_AND_ERRORS.md).

- **Trace ids.** Every request carries an `X-Trace-Id`. The browser generates one (prefix `web-`); otherwise
  the server does. It is returned in the response header, included in every problem body, and
  present in every log line for that request (MDC), so a user's screenshot of an error leads straight to the log entry.
- **Stack traces** never reach the client.

## Testing strategy

The code was written test-first.

**Backend** (JUnit 5, PostgreSQL):
- Integration tests drive the real HTTP layer (MockMvc, and a real port for WebSocket tests) against
  a real PostgreSQL. Tables are truncated between tests.
- The pure engines have exhaustive unit tests: Elo tables, Swiss pairing invariants over many random
  tournaments, bracket progression for every field size, and standings tie-breaks.
- Guard tests check that:
  - every error code is unique and documented;
  - every foreign key is indexed;
  - the documentation lists every environment variable.

**Frontend** (Vitest and Testing Library):
- The API client: token refresh, error mapping, cold-start waiting.
- The UCI parser, the evaluation maths, and the engine driver against the real Stockfish build.
- The chess clock logic: presses, increment, pause and flag fall, and the countdown viewers show.
- Every page and component, rendered in jsdom with the API, the WebSocket and Stockfish replaced by
  fakes (`src/test/`). The tests click through pages as a user would, using labels and roles. They
  check what is sent to the API and what the page shows afterwards, including errors.
- `npm run coverage` measures coverage and fails below the thresholds in `vite.config.ts`
  (93 % of lines); CI runs it on every push and keeps the HTML report.
