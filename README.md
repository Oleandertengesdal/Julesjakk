# Sjakkportal

[![CI](https://github.com/oleandertengesdal/julesjakk/actions/workflows/ci.yml/badge.svg)](https://github.com/oleandertengesdal/julesjakk/actions/workflows/ci.yml)
![Java 21](https://img.shields.io/badge/Java-21-17332b)
![Spring Boot 3.5](https://img.shields.io/badge/Spring%20Boot-3.5-2e7a57)
![React 19](https://img.shields.io/badge/React-19-6e4b32)
![Stockfish 19](https://img.shields.io/badge/Stockfish-19%20WASM-b3243a)

A chess portal for one family. Games are mostly played over the board and registered on a phone
during or after play. The opponent confirms the result, and only then does it count for the Elo ratings
(kept separately for blitz, rapid and classical). Stockfish runs in the browser to analyse finished games.
A living-room TV shows the game in progress, and tournaments pair themselves.

![Sjakkportal on a laptop and a phone: a finished game with Stockfish's move grades, and a live game](docs/images/hero.png)

The interface is in Norwegian (bokmål); code and documentation are in English.

## Features

- **Games**:
  - Register a result, with or without the moves (PGN), or enter moves live, one by one, while the game is played.
  - A result registered by a player stays *pending* until the opponent confirms it; an admin can register or confirm any game.
  - Separate Elo ratings for blitz, rapid and classical, split by time control as on Lichess.
  - Each player sees what they stand to win, draw or lose before a game.
  - An admin can correct a confirmed result or annul a game, with a reason. Ratings are recomputed as
    if the right result had been registered from the start ([how](docs/ARCHITECTURE.md#result-corrections)).
  - The front page and the tournament page show *your* next game first, with the clock, the board and the result one tap away.
- **Chess clock**: a phone at the board becomes the clock. Its time counts down live on the game page
  and the TV. A press by mistake can be taken back, "Ferdig" registers who won, and when a flag falls it offers to register the loss on time ([how](docs/ARCHITECTURE.md#chess-clock)).
- **Analysis**:
  - Stockfish 19 (WebAssembly) runs in a Web Worker on the viewer's device.
  - The analysis gives each player's accuracy (computed exactly as on Lichess) and an estimated playing
    strength for the game. It also grades every move (brilliant → blunder), shows the grade on the board
    and draws an evaluation graph you can tap ([how](docs/ARCHITECTURE.md#accuracy-and-estimated-rating)).
  - Every mistake gets a short explanation and a green arrow for the better move, which one tap plays on the board.
  - Drag or tap pieces on a finished game's board to try your own variations, with Stockfish's verdict at once.
  - The *Stockfish* switch on live and finished games shows its top three lines as the game goes on.
    The two players don't see it during their own live game; spectators and admins do.
  - It is saved, so each game only needs analysing once.
- **TV mode** (`/tv`): a full-screen board for the living room that follows the live game over WebSocket,
  with both clocks when a phone is used as the chess clock. Press F for full screen and E for the evaluation bar.
- **Tournaments**:
  - Formats: round-robin (single or double), Swiss, single and double elimination, and arena.
  - Draws in knockout games are settled by a per-tournament rule: replay, a blitz playoff with armageddon, or straight armageddon (White 5 min, Black 4 min; a draw sends Black through).
  - Someone has to go home early? They leave, their remaining games become walkovers without rating changes, and the round goes on.
- **Leaderboard** (*Toppliste*): a podium and the full table per time category, with each player's
  win-draw-loss record, form and rating change over 30 days, plus family records such as the longest
  winning streak, the month's biggest climber and the most accurate player.
- **Openings** (*Åpninger*): every game with moves is named after its opening, using Lichess's open
  opening list (ECO codes and names). Each opening has a page with its starting position, the variations
  the family has played, who plays it and how it goes for White and Black ([how](docs/ARCHITECTURE.md#openings)).
- **Statistics**:
  - Rating history and head-to-head records.
  - A short summary in plain words on each profile, results against each family member, and
    favourite openings as White and as Black.
  - A matchup forecast from the Elo model, current streaks, medals won and still to win, and tournament placings.
- **Import**: games between family members from Lichess or Chess.com links, for analysis (unrated).
- **Accounts**:
  - Invite codes (no open sign-up) and short-lived refresh-token sessions with reuse detection.
  - Admin password resets, and "managed" players without a login (for the youngest).
  - Everyone can change the name others see; an admin can also change usernames.
- **Made for the whole family**: large text (18 px base), large touch targets, a bottom bar with the
  most-used pages on phones, and a colour badge for each player so names are easy to spot.

## Screenshots

The screenshots show a seeded family with three months of games. The interface text is Norwegian.

| | |
|---|---|
| ![Home page with the live game, results waiting for confirmation and leaderboards](docs/images/home.png) | ![A finished game with Stockfish analysis: accuracy, move grades, turning points and the evaluation graph](docs/images/game-analysis.png) |
| **Home.** The live game, results waiting for you, recent games and leaderboards per category | **Analysis.** Stockfish in the browser: accuracy per player, a grade for every move and the evaluation graph |
| ![Registering a game: players, result, time control and category](docs/images/register-game.png) | ![A game being entered move by move](docs/images/live-game.png) |
| **Register a game.** Tap the opponent's face, then start the clock or say who won. The time control decides the rating category; comment, ending and moves (PGN) are under "Flere valg" | **Live game.** Moves are checked on the server and sent to every viewer at once. Below the board: the head-to-head record |
| ![Player profile with ratings per category, rating history, results and badges](docs/images/player-profile.png) | ![Swiss tournament standings with tie-breaks and rounds](docs/images/tournament-swiss.png) |
| **Profile.** A rating for each category, rating history, streaks, nemesis, accuracy and badges | **Swiss tournament.** Standings with head-to-head, Buchholz and Sonneborn-Berger tie-breaks; rounds pair themselves |
| ![Knockout bracket with a drawn match going to a blitz playoff](docs/images/tournament-knockout.png) | ![Admin page listing every result that waits for confirmation](docs/images/admin-pending.png) |
| **Knockout.** The bracket fills in as results are confirmed. A drawn match here goes to a blitz playoff | **Admin.** Every unconfirmed result in one place, plus invites, passwords and players without a login |
| ![The phone as a chess clock: two halves, the top one turned for the opponent](docs/images/chess-clock.png) | ![A corrected result with the admin's reason, and the panel for correcting or annulling](docs/images/result-correction.png) |
| **Chess clock.** The phone at the board runs the clock, and registers the result when the game is over; each press shows on the game page and the TV at once | **Correcting a result.** The admin gives a reason, everyone sees it, and the ratings are recomputed from the first game |
| ![Leaderboard: a podium for the top three, the full table with form and 30-day change, and family records](docs/images/leaderboard.png) | ![Openings the family plays, each with its starting position, first moves and how it goes for White and Black](docs/images/openings.png) |
| **Leaderboard.** A podium, the table with form and the rating change over 30 days, and family records | **Openings.** Every opening the family has played, with its first moves and results; each opens a page of its own |

**TV mode** (`/tv`) for the living room: the live game full-screen with an evaluation bar, and the
tournament standings along the bottom.

![TV mode: a large board, players, move number and the tournament ticker](docs/images/tv-mode.png)

**On the phone**, where most games are started and registered: my next game, a new game, and a game in progress.

![Three phone screens: the front page with my next game, a new game, and a live game](docs/images/phone.png)

## Architecture

```mermaid
flowchart LR
  subgraph Browser
    SPA["React app"]
    SF["Stockfish 19 WASM<br/>(Web Worker)"]
    SPA <--> SF
  end
  subgraph Vercel
    Static["Static files<br/>+ security headers"]
    Rewrite["/api/* rewrite"]
  end
  subgraph Render
    API["Spring Boot API<br/>REST + STOMP"]
  end
  DB[("PostgreSQL 16<br/>Neon")]
  Ext["Lichess / Chess.com"]

  SPA -- "HTML, JS, WASM" --> Static
  SPA -- "REST /api (same origin, refresh cookie)" --> Rewrite --> API
  SPA <-- "WebSocket /ws (STOMP, live updates)" --> API
  API --> DB
  API -- "import, fixed URLs only" --> Ext
```

The browser reaches the API through the frontend's own domain, so the refresh cookie is first-party,
including in Safari. WebSockets cannot pass through a Vercel rewrite, so the live connection goes
straight to Render; it authenticates with the access token, not the cookie.
[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) has the details.

| Part | Technology |
|------|------------|
| Backend | Java 21, Spring Boot 3.5 (Web, Security, Data JPA, WebSocket), Flyway, Bucket4j, jjwt, `io.github.wolfraam:chessgame` |
| Database | PostgreSQL 16 |
| Frontend | React 19, TypeScript, Vite, Tailwind CSS 4, React Router 7, react-chessboard, chess.js, Recharts, STOMP.js |
| Engine | Stockfish 19 "lite" WebAssembly build, single-threaded (no special headers needed) |
| Tests | JUnit 5 + Spring MockMvc against a real PostgreSQL (backend); Vitest + Testing Library (frontend) |

## Documentation

| Document | Contents |
|----------|----------|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System design, game lifecycle, live updates, the Stockfish worker, Elo maths, tournament engine, concurrency |
| [docs/API_AND_ERRORS.md](docs/API_AND_ERRORS.md) | Every endpoint, the error format, the complete error-code catalog, troubleshooting |
| [docs/SECURITY.md](docs/SECURITY.md) | Threat model, sessions, invites, rate limits, headers, known limitations |
| [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) | Step by step: Neon, Render, Vercel, first admin, checks, backups, costs |

## Quick start (local)

Requires Java 21, Node 22 and Docker.

```bash
docker compose up -d                     # PostgreSQL 16 on localhost:5432 (also creates the test database)

cd backend
SJAKKPORTAL_ADMIN_USERNAME=admin SJAKKPORTAL_ADMIN_PASSWORD='choose-a-password' ./gradlew bootRun
# API on http://localhost:8080

cd ../frontend                           # in a second terminal
npm install                              # also copies the Stockfish engine into public/stockfish
npm run dev                              # http://localhost:5173 (proxies /api and /ws to :8080)
```

Log in as `admin`. You will be asked to choose a new password first. Then go to **Admin → Invitasjoner**
to create an invite code for the family.

Against Neon instead (after `neon deploy` has written `.env.local`, see [DEPLOYMENT.md](docs/DEPLOYMENT.md#1-database-neon)):

```bash
npm run build && npm start               # backend on :8080 with the Neon variables; npm run smoke checks it
```

### Tests

```bash
cd backend && ./gradlew test             # 1202 tests against the PostgreSQL from docker compose
cd backend && ./gradlew check            # the same, plus coverage; fails below 92 % of lines or 80 % of branches
cd frontend && npm test                  # 297 tests, including the engine driver against real Stockfish
cd frontend && npm run coverage          # the same, with coverage; fails below 93 % of lines
cd frontend && npm run build             # type-check and production build
```

`./gradlew test -PreportOnly` runs every test without stopping the build on failures; the report is
written to `backend/build/reports/tests/test/index.html`, and the coverage report to
`backend/build/reports/jacoco/test/html/index.html`. CI runs both suites, with coverage, on every push
([.github/workflows/ci.yml](.github/workflows/ci.yml)).

## Configuration

Backend settings are environment variables; the defaults suit local development with
`docker-compose.yml`. Examples: [backend/.env.example](backend/.env.example), [frontend/.env.example](frontend/.env.example).

| Variable | Default | Purpose |
|----------|---------|---------|
| `DATABASE_URL` | `jdbc:postgresql://localhost:5432/sjakkportal` | The app's database. Neon's pooled URL as it is (`postgresql://user:password@ep-…-pooler…/neondb?sslmode=require&channel_binding=require`), or a JDBC URL |
| `DATABASE_URL_UNPOOLED` | derived from `DATABASE_URL` | Neon's direct URL, used for Flyway's migrations ([why](docs/DEPLOYMENT.md#1-database-neon)) |
| `DATABASE_USERNAME` | `sjakkportal`, or the user in `DATABASE_URL` | Database user; overrides the one in the URL |
| `DATABASE_PASSWORD` | `sjakkportal`, or the password in `DATABASE_URL` | Database password; overrides the one in the URL |
| `DATABASE_POOL_SIZE` | `5` | Maximum database connections |
| `PORT` | `8080` | HTTP port (Render sets this to 10000) |
| `SJAKKPORTAL_JWT_SECRET` | random per start | Base64 key (≥ 256 bits) that signs access tokens. **Set it in production**: `openssl rand -base64 48` |
| `SJAKKPORTAL_ALLOWED_ORIGINS` | `http://localhost:5173` | Exact frontend origins, comma-separated. Requests and WebSocket handshakes from other origins are refused |
| `SJAKKPORTAL_COOKIE_SAME_SITE` | `Lax` | SameSite attribute of the refresh cookie. `Lax` when `/api` is proxied through the frontend's domain |
| `SJAKKPORTAL_ADMIN_USERNAME` | empty | First admin, created at startup only while no admin exists |
| `SJAKKPORTAL_ADMIN_PASSWORD` | empty | Its temporary password; it must be changed at first login |
| `SJAKKPORTAL_CLIENT_IP_HEADER` | empty | Header to take the client address from, for per-address rate limits. Empty: the connection address. See [docs/SECURITY.md](docs/SECURITY.md#client-address-behind-proxies) |
| `SJAKKPORTAL_CLIENT_IP_TRUSTED_HOPS` | `1` | Which entry of that header to use, counted from the right |
| `RENDER_EXTERNAL_URL` | set by Render | The server's public address. The keep-awake pings go to it ([holidays](docs/DEPLOYMENT.md#christmas-holidays)) |
| `SJAKKPORTAL_KEEP_AWAKE_URL` | `RENDER_EXTERNAL_URL` | Address to ping instead. Empty, and no `RENDER_EXTERNAL_URL`: keep-awake is off |
| `SJAKKPORTAL_KEEP_AWAKE_FROM` | `2026-12-20` | First day the server is kept awake 10:00–20:00 Oslo time |
| `SJAKKPORTAL_KEEP_AWAKE_UNTIL` | `2027-01-01` | Last day (included) |
| `VITE_API_URL` | empty | Frontend build: API base URL. Empty when `/api` is on the same origin (the dev proxy, the Vercel rewrite) |
| `VITE_WS_URL` | empty | Frontend build: WebSocket URL. In production `wss://<render-service>.onrender.com/ws` |

Rate limits and token lifetimes are in [application.yml](backend/src/main/resources/application.yml)
(`sjakkportal.rate-limit.*`, `sjakkportal.jwt.*`).

## Deployment

Recommended: Vercel (frontend) + Render (backend, Docker) + Neon (PostgreSQL). All three have free
tiers that fit a family. The step-by-step guide is in [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md). It
also covers what the free tiers cost you: the backend sleeps after 15 quiet minutes and takes about
a minute to wake.

## Repository layout

```
backend/            Spring Boot API (Dockerfile, Gradle build, Flyway migrations in src/main/resources/db/migration)
frontend/           React app (vercel.json, Stockfish copied to public/stockfish on install)
docs/               Architecture, API and error catalog, security, deployment
docker-compose.yml  Local PostgreSQL
render.yaml         Render Blueprint for the backend
.github/workflows/  CI
```
